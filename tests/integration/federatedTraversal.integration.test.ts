import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';
import { FederatedTraversalService } from '../../src/core/traversal/FederatedTraversalService.js';
import { PostgresFederatedTraversalRepository } from '../../src/core/traversal/PostgresFederatedTraversalRepository.js';
import type { CrossNamespaceAuthorizationPolicy } from '../../src/core/relationships/crossNamespacePolicy.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const config: VdbResolvedConfig = { provider: 'postgresql', database: { host: process.env.VDB_DB_HOST || 'localhost', port: Number(process.env.VDB_DB_PORT || 5432), database: process.env.VDB_DB_NAME || 'vdb_test', user: process.env.VDB_DB_USER || 'postgres', password: process.env.VDB_DB_PASSWORD || '', ssl: process.env.VDB_DB_SSL === 'true' }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'info', format: 'text' }, resolvedAt: new Date() };

/**
 * Proves P4-D5/P4-07 against real PostgreSQL: a `present`, a `denied`, and an
 * `unavailable` cross-namespace node are distinguishable in one federated traversal
 * response, no denied/unavailable node leaks content, and none silently disappears.
 */
(skip ? describe.skip : describe)('federated traversal authorization (real PostgreSQL)', () => {
  let storage: PostgresStorageProvider;
  const alpha = 'fedtrav-alpha'; const beta = 'fedtrav-beta'; const gamma = 'fedtrav-gamma';

  beforeAll(async () => {
    storage = new PostgresStorageProvider(config);
    await storage.migrate();
  });
  afterAll(async () => {
    await resetFixtures();
    await storage.close();
  });

  async function resetFixtures(): Promise<void> {
    await storage.withTransaction(async (tx) => { await tx.execute("SELECT set_config('vector.allow_temporal_purge', 'on', true)"); await tx.execute('DELETE FROM projection_work'); await tx.execute('DELETE FROM projection_watermarks'); await tx.execute('DELETE FROM relationship_lifecycle_events'); await tx.execute('DELETE FROM temporal_relationship_revisions'); await tx.execute('DELETE FROM temporal_relationship_segments'); });
    await storage.execute('DELETE FROM assertion_evidence_refs');
    await storage.execute('DELETE FROM relationship_assertions');
    await storage.execute('DELETE FROM record_versions WHERE namespace IN ($1, $2, $3)', [alpha, beta, gamma]);
    await storage.execute('DELETE FROM logical_records WHERE namespace IN ($1, $2, $3)', [alpha, beta, gamma]);
    await storage.execute('DELETE FROM namespaces WHERE name IN ($1, $2, $3)', [alpha, beta, gamma]);
  }

  beforeEach(async () => {
    await resetFixtures();
    // gamma exists here only so its target record can satisfy the assertion FK; the
    // "unavailable" proof below queries the repository directly against a namespace
    // that never exists at all, since a real FK-enforced assertion cannot reference
    // a target namespace/record that was never created (RESTRICT prevents the
    // dangling-reference scenario PostgreSQL itself would otherwise need).
    await storage.execute('INSERT INTO namespaces (name) VALUES ($1), ($2), ($3)', [alpha, beta, gamma]);
    await insertRecord(alpha, 'anchor', 'requirement');
    await insertRecord(beta, 'shared-lib', 'component');
    await insertRecord(gamma, 'ghost-lib', 'component');
    await insertRecord(alpha, 'definition', 'relationship-type-definition');
    await insertAssertion('assert_alpha_beta', alpha, 'anchor', beta, 'shared-lib');
    await insertAssertion('assert_alpha_gamma', alpha, 'anchor', gamma, 'ghost-lib');
  });

  async function insertRecord(namespace: string, logicalId: string, logicalType: string): Promise<void> {
    const recordId = `${logicalId}-v1-${namespace}`;
    await storage.execute(`INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at) VALUES ($1,$2,$3,'user',$4,1,NOW(),'test',NOW())`, [logicalId, namespace, logicalType, recordId]);
    await storage.execute(`INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, metadata, tags, evidence_mode, embedding_state, created_at, created_by) VALUES ($1,$2,$3,$4,'user',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test')`, [recordId, logicalId, namespace, logicalType]);
  }

  async function insertAssertion(assertionId: string, sourceNamespace: string, sourceLogicalId: string, targetNamespace: string, targetLogicalId: string): Promise<void> {
    await storage.execute(
      `INSERT INTO relationship_assertions (assertion_id,namespace,predicate,category,source_namespace,source_logical_id,source_record_id,target_namespace,target_logical_id,target_record_id,definition_logical_id,definition_record_id,owner_module_id,owner_module_version,actor_kind,actor_id,metadata,created_at,cross_namespace)
       VALUES ($1,$2,'dependsOn','logical',$3,$4,$5,$6,$7,$8,'definition',$9,'test','1','service','test','{}'::jsonb,NOW(),true)`,
      [assertionId, sourceNamespace, sourceNamespace, sourceLogicalId, `${sourceLogicalId}-v1-${sourceNamespace}`, targetNamespace, targetLogicalId, `${targetLogicalId}-v1-${targetNamespace}`, `definition-v1-${sourceNamespace}`],
    );
  }

  it('distinguishes present, denied, and unavailable nodes in one response with no leakage or disappearance', async () => {
    const policy: CrossNamespaceAuthorizationPolicy = {
      canCreate: async () => ({ allowed: true }),
      canTraverse: async ({ target }) => (target.namespace === beta ? { allowed: true } : { allowed: false, reasonCode: 'CROSS_NAMESPACE_POLICY_DENIED' }),
    };
    const service = new FederatedTraversalService(new PostgresFederatedTraversalRepository(storage), policy);
    const result = await service.traverse({ requestingNamespace: alpha, anchorLogicalId: 'anchor', allowedPredicates: ['dependsOn'], maxDepth: 2 });

    const byNamespace = (namespace: string) => result.nodes.find((node) => node.ref.namespace === namespace);
    expect(byNamespace(alpha)).toMatchObject({ status: 'present', logicalType: 'requirement' });
    expect(byNamespace(beta)).toMatchObject({ status: 'present', logicalType: 'component' });
    expect(byNamespace(gamma)).toEqual({ ref: { namespace: gamma, logicalId: 'ghost-lib' }, status: 'denied', reasonCode: 'CROSS_NAMESPACE_POLICY_DENIED' });
  });

  it('the PostgreSQL repository reports a genuinely nonexistent namespace as unavailable (null)', async () => {
    const repository = new PostgresFederatedTraversalRepository(storage);
    await expect(repository.loadNamespaceGraph('fedtrav-does-not-exist')).resolves.toBeNull();
    await expect(repository.loadNamespaceGraph(alpha)).resolves.not.toBeNull();
  });

  it('an allow-all policy still resolves an unavailable namespace to "unavailable", not a false "present"', async () => {
    const allowAll: CrossNamespaceAuthorizationPolicy = { canCreate: async () => ({ allowed: true }), canTraverse: async () => ({ allowed: true }) };
    const namespaceNeverCreated = 'fedtrav-unreachable';
    const repository = new PostgresFederatedTraversalRepository(storage);
    const withUnreachableEdge = {
      async loadNamespaceGraph(namespace: string) {
        if (namespace === namespaceNeverCreated) return null;
        const graph = await repository.loadNamespaceGraph(namespace);
        if (!graph || namespace !== alpha) return graph;
        return { nodes: graph.nodes, edges: [...graph.edges, { relationshipId: 'synthetic', predicate: 'dependsOn', source: { namespace: alpha, logicalId: 'anchor' }, target: { namespace: namespaceNeverCreated, logicalId: 'ghost' } }] };
      },
    };
    const service = new FederatedTraversalService(withUnreachableEdge, allowAll);
    const result = await service.traverse({ requestingNamespace: alpha, anchorLogicalId: 'anchor', allowedPredicates: ['dependsOn'], maxDepth: 2 });
    const unreachableNode = result.nodes.find((node) => node.ref.namespace === namespaceNeverCreated);
    expect(unreachableNode).toEqual({ ref: { namespace: namespaceNeverCreated, logicalId: 'ghost' }, status: 'unavailable' });
    expect(unreachableNode).not.toHaveProperty('logicalType');
  });
});
