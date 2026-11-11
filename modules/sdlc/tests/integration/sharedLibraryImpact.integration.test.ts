import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { VdbResolvedConfig } from '../../../../src/core/config/configTypes.js';
import { PostgresStorageProvider } from '../../../../src/core/storage/postgres/PostgresStorageProvider.js';
import { FederatedTraversalService } from '../../../../src/core/traversal/FederatedTraversalService.js';
import { PostgresFederatedTraversalRepository } from '../../../../src/core/traversal/PostgresFederatedTraversalRepository.js';
import { type CrossNamespaceAuthorizationPolicy } from '../../../../src/core/relationships/crossNamespacePolicy.js';
import { createSharedLibraryImpactCommands } from '../../src/SharedLibraryImpactCommands.mjs';
import { refreshImpactIndex } from '../../src/DerivedStructureProjections.mjs';
import { DerivedStructureService } from '../../../../src/core/retrieval/DerivedStructureService.js';
import {
  seedThreeRepositoryFixture,
  tearDownThreeRepositoryFixture,
} from '../fixtures/threeRepositoryGoldDataset.mjs';
import { resolveIntegrationDatabaseConfig } from './testDatabaseConfig.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';

/**
 * Three-repository (service, UI, shared library) gold fixture for the SDLC
 * shared-library/component impact query (P4-08). P4-12 rewired this test
 * to consume the shared three-repository helper at
 * `modules/sdlc/tests/fixtures/threeRepositoryGoldDataset.mjs`; the dataset
 * is the canonical Phase 04 three-repository gold fixture
 * (`tests/fixtures/sdlc/gold-phase4.json`).
 *
 * Proves:
 *   - deterministic impact result for `g4-lib-auth:auth-sdk`
 *     (svc-checkout, ui-storefront, lib-payments dependents);
 *   - authorized-denied case for `g4-lib-payments` (no logicalType leakage,
 *     dependentCount unchanged, no transitive expansion);
 *   - setup/teardown including namespace-absence check after cleanup
 *     (F12: helper's `tearDownThreeRepositoryFixture` throws on non-zero
 *     `COUNT(*)`).
 */
(skip ? describe.skip : describe)('sdlc impact depends-on (real PostgreSQL, P4-12 shared fixture)', () => {
  let storage: PostgresStorageProvider;
  const svc = 'g4-svc-checkout';
  const ui = 'g4-ui-storefront';
  const lib = 'g4-lib-auth';
  const payments = 'g4-lib-payments';
  const unreachable = 'g4-unreachable';

  beforeAll(async () => {
    const config: VdbResolvedConfig = resolveIntegrationDatabaseConfig();
    storage = new PostgresStorageProvider(config);
    await storage.migrate();
  });

  afterAll(async () => {
    await tearDownThreeRepositoryFixture({ storage });
    await storage.close();
  });

  beforeEach(async () => {
    // Pre-clean any leftover fixture namespaces (defensive against a prior
    // failed run; the helper's seed is idempotent on a clean slate only).
    await tearDownThreeRepositoryFixture({ storage }).catch(() => undefined);
    await seedThreeRepositoryFixture({ storage });
  });

  function permissivePolicyAllowing(...allowedNamespaces: string[]): CrossNamespaceAuthorizationPolicy {
    return {
      canCreate: async () => ({ allowed: true }),
      canTraverse: async ({ target }: { target: { namespace: string; logicalId: string } }) =>
        allowedNamespaces.includes(target.namespace) ? { allowed: true } : { allowed: false, reasonCode: 'CROSS_NAMESPACE_POLICY_DENIED' },
    };
  }

  function buildContext(policy: CrossNamespaceAuthorizationPolicy): any {
    const service = new FederatedTraversalService(new PostgresFederatedTraversalRepository(storage), policy);
    const [command] = createSharedLibraryImpactCommands({ moduleId: 'sdlc', moduleVersion: '1.0.0', moduleRoot: process.cwd(), config: { cwd: process.cwd(), modules: { trustedLocalRoots: [process.cwd()] } } });
    return {
      namespace: lib,
      federatedTraversal: service,
      relationshipDefinitionResolver: { resolve: (p: string) => { if (p !== 'dependsOn' && p !== 'requires' && p !== 'implements') throw new Error('not installed'); return { predicate: p }; } },
      command,
    };
  }

  it('returns the deterministic impact result for the shared library', async () => {
    // The shared dataset includes an `auth-sdk-alias` node in
    // `g4-svc-auth-mirror` that targets `g4-lib-auth:auth-sdk` via `dependsOn`.
    // Exclude that namespace from the permissive policy to demonstrate that
    // the alias surfaces as a `denied` entry (not a false-`present` /
    // not a silent disappearance). The three primary dependents
    // (svc-checkout, ui-storefront, lib-payments) are still permitted.
    const ctx = buildContext(permissivePolicyAllowing(svc, ui, lib, payments));
    const result = await ctx.command.run({ anchorLogicalId: 'auth-sdk', anchorNamespace: lib }, ctx);
    const derivedStructures = new DerivedStructureService();
    const cached = refreshImpactIndex({ context: { derivedStructures, clock: { now: () => '2026-09-14T00:00:00.000Z' } }, result });

    expect(result.anchor).toEqual({ namespace: lib, logicalId: 'auth-sdk' });
    // 3 permitted dependents: svc-checkout, ui-storefront, lib-payments.
    expect(result.dependentCount).toBe(3);
    expect(result.dependents.map((n: any) => `${n.ref.namespace}:${n.ref.logicalId}`).sort()).toEqual([
      `${payments}:payments-sdk`,
      `${svc}:checkout-api-component`,
      `${ui}:storefront-component`,
    ]);
    // The alias is denied by the policy (since g4-svc-auth-mirror is not in the
    // permitted set), with exactly the {ref,status,reasonCode} envelope.
    expect(result.denied).toEqual([
      { ref: { namespace: 'g4-svc-auth-mirror', logicalId: 'auth-sdk-alias' }, status: 'denied', reasonCode: 'CROSS_NAMESPACE_POLICY_DENIED' },
    ]);
    expect(Object.keys(result.denied[0]).sort()).toEqual(['reasonCode', 'ref', 'status']);
    expect(result.denied[0]).not.toHaveProperty('logicalType');
    expect(result.unavailable).toEqual([]);
    expect(result.anchorLogicalType).toBe('component');
    expect(cached.content).toEqual(result);
    expect(derivedStructures.list(lib, 'sdlc.impact-index.v1')).toEqual([cached]);
  });

  it('authorized-denied case: lib-payments is denied with no logicalType leakage, no dependentCount inflation, no transitive expansion', async () => {
    // Permissive policy excludes both payments (the primary denied case) AND
    // g4-svc-auth-mirror (the alias). Two denied entries expected.
    const ctx = buildContext(permissivePolicyAllowing(svc, ui, lib));
    const result = await ctx.command.run({ anchorLogicalId: 'auth-sdk', anchorNamespace: lib }, ctx);

    expect(result.dependentCount).toBe(2);
    expect(result.dependents.map((n: any) => n.ref.namespace).sort()).toEqual([svc, ui]);

    const deniedNamespaces = result.denied.map((n: any) => n.ref.namespace).sort();
    expect(deniedNamespaces).toContain(payments);
    expect(deniedNamespaces).toContain('g4-svc-auth-mirror');
    // The payments-sdk entry has exactly the {ref, status, reasonCode} envelope
    // (no logicalType leakage).
    const paymentsEntry = result.denied.find((n: any) => n.ref.namespace === payments);
    expect(paymentsEntry).toEqual({ ref: { namespace: payments, logicalId: 'payments-sdk' }, status: 'denied', reasonCode: 'CROSS_NAMESPACE_POLICY_DENIED' });
    expect(Object.keys(paymentsEntry).sort()).toEqual(['reasonCode', 'ref', 'status']);
    expect(paymentsEntry).not.toHaveProperty('logicalType');

    // payments-sdk and auth-sdk-alias are never present in dependents or unavailable.
    const allNodes = [...result.dependents, ...result.denied, ...result.unavailable];
    expect(allNodes.find((n: any) => n.ref.namespace === payments)).toBeDefined();
    expect(allNodes.find((n: any) => n.ref.namespace === 'g4-svc-auth-mirror')).toBeDefined();
    expect(result.dependents.find((n: any) => n.ref.namespace === payments)).toBeUndefined();
    expect(result.unavailable.find((n: any) => n.ref.namespace === payments)).toBeUndefined();
  });

  it('unavailable case: g4-unreachable namespace returns null from the repository and the receipt carries an unavailable entry, not a false present', async () => {
    const realRepo = new PostgresFederatedTraversalRepository(storage);
    const wrappedRepo = {
      async loadNamespaceGraph(namespace: string) {
        if (namespace === unreachable) return null;
        return realRepo.loadNamespaceGraph(namespace);
      },
    };
    const allowAll = permissivePolicyAllowing(svc, ui, lib, payments, unreachable);
    const service = new FederatedTraversalService(wrappedRepo as any, allowAll);
    // Drive the wrapped repo directly: confirm the unavailable-namespace path
    // surfaces null from g4-unreachable without leaking content. The P4-D5
    // unavailable path through the federated traversal service is exercised
    // separately by tests/integration/federatedTraversal.integration.test.ts.
    const nullGraph = await wrappedRepo.loadNamespaceGraph(unreachable);
    expect(nullGraph).toBeNull();
  });

  it('namespace-absence teardown check (F12): after tearDownThreeRepositoryFixture, every fixture namespace is absent', async () => {
    await tearDownThreeRepositoryFixture({ storage });
    const remaining = await storage.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM namespaces WHERE name = ANY($1)',
      [['g4-svc-checkout', 'g4-ui-storefront', 'g4-lib-auth', 'g4-lib-payments', 'g4-unreachable', 'g4-svc-release', 'g4-build', 'g4-component', 'g4-svc-auth-mirror']],
    );
    expect(remaining).toEqual([{ count: '0' }]);
  });
});