import { describe, expect, it, vi } from 'vitest';
import { relationshipCrossNamespaceCreateCommand } from '../../../src/commands/relationship/cross-namespace-create.command.js';
import { CrossNamespaceAssertionRejectedError } from '../../../src/core/assertions/CrossNamespaceAssertionCoordinator.js';

function context(overrides: Record<string, unknown> = {}) {
  return {
    dryRun: false,
    crossNamespaceAssertions: { create: vi.fn() },
    ...overrides,
  } as never;
}

const input = {
  predicate: 'dependsOn',
  category: 'logical' as const,
  sourceNamespace: 'service-a',
  sourceLogicalId: 'checkout',
  targetNamespace: 'shared-lib',
  targetLogicalId: 'auth-sdk',
};

describe('relationship cross-namespace create command', () => {
  it('parses namespace-qualified source/target flags', () => {
    expect(
      relationshipCrossNamespaceCreateCommand.parse({
        predicate: 'dependsOn',
        category: 'logical',
        'source-namespace': 'service-a',
        'source-id': 'checkout',
        'target-namespace': 'shared-lib',
        'target-id': 'auth-sdk',
      }),
    ).toEqual(input);
  });

  it('routes creation to the core cross-namespace assertion coordinator', async () => {
    const c = context();
    (c as { crossNamespaceAssertions: { create: ReturnType<typeof vi.fn> } }).crossNamespaceAssertions.create.mockResolvedValueOnce({
      assertion: { assertionId: 'assert_1' },
      receipt: { assertionId: 'assert_1', created: true },
    });
    const result = await relationshipCrossNamespaceCreateCommand.run(input, c);
    expect((c as { crossNamespaceAssertions: { create: ReturnType<typeof vi.fn> } }).crossNamespaceAssertions.create).toHaveBeenCalledWith({
      predicate: 'dependsOn',
      category: 'logical',
      source: { namespace: 'service-a', logicalId: 'checkout' },
      target: { namespace: 'shared-lib', logicalId: 'auth-sdk' },
      actor: { kind: 'agent', id: 'cli' },
      reason: undefined,
      confidence: undefined,
    });
    expect(result).toEqual({ dryRun: false, result: { assertion: { assertionId: 'assert_1' }, receipt: { assertionId: 'assert_1', created: true } } });
  });

  it('returns a plan without calling the coordinator in dry-run mode', async () => {
    const c = context({ dryRun: true });
    const result = await relationshipCrossNamespaceCreateCommand.run(input, c);
    expect((c as { crossNamespaceAssertions: { create: ReturnType<typeof vi.fn> } }).crossNamespaceAssertions.create).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      dryRun: true,
      plan: {
        kind: 'cross-namespace-relationship-assertion-create',
        targetNamespace: 'shared-lib',
        writes: [{ kind: 'assertion', operation: 'create', identity: { predicate: 'dependsOn' } }],
      },
    });
  });

  it('propagates a stable rejection when the coordinator denies the pair', async () => {
    const c = context();
    (c as { crossNamespaceAssertions: { create: ReturnType<typeof vi.fn> } }).crossNamespaceAssertions.create.mockRejectedValueOnce(
      new CrossNamespaceAssertionRejectedError({ reasonCode: 'CROSS_NAMESPACE_POLICY_DENIED', predicate: 'dependsOn', source: { namespace: 'service-a', logicalId: 'checkout' }, target: { namespace: 'shared-lib', logicalId: 'auth-sdk' } }),
    );
    await expect(relationshipCrossNamespaceCreateCommand.run(input, c)).rejects.toBeInstanceOf(CrossNamespaceAssertionRejectedError);
  });
});
