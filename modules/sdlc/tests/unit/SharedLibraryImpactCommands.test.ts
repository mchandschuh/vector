import { describe, expect, it } from 'vitest';
import { createSharedLibraryImpactCommands } from '../../src/SharedLibraryImpactCommands.mjs';

describe('sdlc impact depends-on command factory', () => {
  it('returns exactly one command with closed inputSchema', () => {
    const commands = createSharedLibraryImpactCommands({ moduleId: 'sdlc', moduleVersion: '1.0.0', moduleRoot: process.cwd(), config: { cwd: process.cwd(), modules: { trustedLocalRoots: [process.cwd()] } } });
    expect(commands).toHaveLength(1);
    const c = commands[0];
    expect(c.name).toBe('sdlc impact depends-on');
    expect(c.command).toBe('sdlc impact depends-on <logical-id>');
    expect(c.supportsCommandFile).toBe(true);
    expect(c.inputSchema.additionalProperties).toBe(false);
    expect(c.inputSchema.required).toEqual(['anchorLogicalId']);
  });

  it('run calls context.federatedTraversal.traverse exactly once with the requesting namespace and the anchor logicalId', async () => {
    const commands = createSharedLibraryImpactCommands({ moduleId: 'sdlc', moduleVersion: '1.0.0', moduleRoot: process.cwd(), config: { cwd: process.cwd(), modules: { trustedLocalRoots: [process.cwd()] } } });
    const c = commands[0];
    const calls: any[] = [];
    const traversalResult = {
      anchor: { namespace: 'svc-checkout', logicalId: 'auth-sdk' },
      nodes: [
        { ref: { namespace: 'svc-checkout', logicalId: 'auth-sdk' }, status: 'present', logicalType: 'component' },
        { ref: { namespace: 'svc-checkout', logicalId: 'checkout-api' }, status: 'present', logicalType: 'code-artifact' },
        { ref: { namespace: 'ui-storefront', logicalId: 'storefront-app' }, status: 'present', logicalType: 'code-artifact' },
      ],
      paths: [],
      bounds: { maxDepth: 2, maxNodes: 100, maxPaths: 100 },
      truncated: [],
    };
    const context = {
      namespace: 'svc-checkout',
      federatedTraversal: {
        traverse: async (req: any) => { calls.push(req); return traversalResult; },
      },
    };
    const result = await c.run({ anchorLogicalId: 'auth-sdk' }, context);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual({ requestingNamespace: 'svc-checkout', anchorLogicalId: 'auth-sdk', allowedPredicates: ['dependsOn', 'requires', 'implements'], maxDepth: 2 });
    expect(result.dependentCount).toBe(2);
    expect(result.dependents.map((n: any) => n.ref.namespace)).toEqual(['svc-checkout', 'ui-storefront']);
  });

  it('rejects when the anchor namespace is not the requesting namespace', async () => {
    const commands = createSharedLibraryImpactCommands({ moduleId: 'sdlc', moduleVersion: '1.0.0', moduleRoot: process.cwd(), config: { cwd: process.cwd(), modules: { trustedLocalRoots: [process.cwd()] } } });
    const c = commands[0];
    const calls: any[] = [];
    const context = {
      namespace: 'svc-checkout',
      federatedTraversal: { traverse: async (req: any) => { calls.push(req); throw new Error('must not be called'); } },
    };
    await expect(c.run({ anchorLogicalId: 'auth-sdk', anchorNamespace: 'lib-auth' }, context)).rejects.toThrow(/anchorNamespace/);
    expect(calls).toHaveLength(0);
  });

  it('rejects an unknown predicate before calling the traversal façade', async () => {
    const commands = createSharedLibraryImpactCommands({ moduleId: 'sdlc', moduleVersion: '1.0.0', moduleRoot: process.cwd(), config: { cwd: process.cwd(), modules: { trustedLocalRoots: [process.cwd()] } } });
    const c = commands[0];
    const calls: any[] = [];
    const context = {
      namespace: 'svc-checkout',
      federatedTraversal: { traverse: async (req: any) => { calls.push(req); throw new Error('must not be called'); } },
      relationshipDefinitionResolver: {
        resolve: (p: string) => { if (p === 'unknownPredicate') throw new Error('not installed'); return { predicate: p }; },
      },
    };
    await expect(c.run({ anchorLogicalId: 'auth-sdk', predicates: ['unknownPredicate'] }, context)).rejects.toThrow(/unknownPredicate/);
    expect(calls).toHaveLength(0);
  });

  it('does not propagate logicalType into the dependents list when traversal accidentally includes one for a denied node', async () => {
    const commands = createSharedLibraryImpactCommands({ moduleId: 'sdlc', moduleVersion: '1.0.0', moduleRoot: process.cwd(), config: { cwd: process.cwd(), modules: { trustedLocalRoots: [process.cwd()] } } });
    const c = commands[0];
    const traversalResult = {
      anchor: { namespace: 'svc-checkout', logicalId: 'auth-sdk' },
      nodes: [
        { ref: { namespace: 'svc-checkout', logicalId: 'auth-sdk' }, status: 'present', logicalType: 'component' },
        // malformed denied entry — must still be partitioned as denied and never appear in dependents
        { ref: { namespace: 'lib-payments', logicalId: 'payments-sdk' }, status: 'denied', reasonCode: 'CROSS_NAMESPACE_POLICY_DENIED', logicalType: 'should-not-appear' } as any,
      ],
      paths: [],
      bounds: { maxDepth: 2, maxNodes: 100, maxPaths: 100 },
      truncated: [],
    };
    const context = { namespace: 'svc-checkout', federatedTraversal: { traverse: async () => traversalResult } };
    const result = await c.run({ anchorLogicalId: 'auth-sdk' }, context);
    expect(result.dependents.length).toBe(0);
    expect(result.denied).toHaveLength(1);
    expect(result.dependentCount).toBe(0);
  });

  it('throws when the context has no federatedTraversal façade', async () => {
    const commands = createSharedLibraryImpactCommands({ moduleId: 'sdlc', moduleVersion: '1.0.0', moduleRoot: process.cwd(), config: { cwd: process.cwd(), modules: { trustedLocalRoots: [process.cwd()] } } });
    const c = commands[0];
    await expect(c.run({ anchorLogicalId: 'auth-sdk' }, { namespace: 'svc-checkout' } as any)).rejects.toThrow(/federatedTraversal/);
  });
});