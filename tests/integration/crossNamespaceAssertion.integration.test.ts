import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { SystemClock } from '../../src/core/contracts/Clock.js';
import { DefaultIdGenerator } from '../../src/core/ids/DefaultIdGenerator.js';
import { CrossNamespaceAssertionCoordinator, CrossNamespaceAssertionRejectedError, PostgresRelationshipAssertionRepository } from '../../src/core/assertions/index.js';
import { DenyAllCrossNamespacePolicy, type CrossNamespaceAuthorizationPolicy } from '../../src/core/relationships/crossNamespacePolicy.js';
import { PostgresRelationshipDefinitionResolver, PROTECTED_CORE_DEFAULT_RELATIONSHIP_DEFINITION, RelationshipDefinitionService } from '../../src/core/relationships/index.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const config: VdbResolvedConfig = { provider: 'postgresql', database: { host: process.env.VDB_DB_HOST || 'localhost', port: Number(process.env.VDB_DB_PORT || 5432), database: process.env.VDB_DB_NAME || 'vdb_test', user: process.env.VDB_DB_USER || 'postgres', password: process.env.VDB_DB_PASSWORD || '', ssl: process.env.VDB_DB_SSL === 'true' }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'info', format: 'text' }, resolvedAt: new Date() };
const allowPolicy: CrossNamespaceAuthorizationPolicy = { canCreate: async () => ({ allowed: true }), canTraverse: async () => ({ allowed: true }) };

(skip ? describe.skip : describe)('cross-namespace assertion creation', () => {
  let storage: PostgresStorageProvider; let definitions: RelationshipDefinitionService; let resolver: PostgresRelationshipDefinitionResolver;
  const ids = new DefaultIdGenerator(); const clock = new SystemClock();
  const alpha = 'xns-alpha'; const beta = 'xns-beta';

  beforeAll(async () => {
    storage = new PostgresStorageProvider(config);
    await storage.migrate();
    resolver = new PostgresRelationshipDefinitionResolver(storage);
    definitions = new RelationshipDefinitionService(storage, ids, clock, undefined, resolver);
  });
  afterAll(async () => storage.close());

  beforeEach(async () => {
    resolver.invalidate();
    await storage.withTransaction(async (tx) => { await tx.execute("SELECT set_config('vector.allow_temporal_purge', 'on', true)"); await tx.execute('DELETE FROM projection_work'); await tx.execute('DELETE FROM projection_watermarks'); await tx.execute('DELETE FROM relationship_lifecycle_events'); await tx.execute('DELETE FROM temporal_relationship_revisions'); await tx.execute('DELETE FROM temporal_relationship_segments'); });
    await storage.execute('DELETE FROM assertion_evidence_refs');
    await storage.execute('DELETE FROM relationship_assertions');
    await storage.execute('DELETE FROM active_relationship_definitions WHERE namespace IN ($1, $2)', [alpha, beta]);
    await storage.execute('DELETE FROM record_versions WHERE namespace IN ($1, $2)', [alpha, beta]);
    await storage.execute('DELETE FROM logical_records WHERE namespace IN ($1, $2)', [alpha, beta]);
    await storage.execute('DELETE FROM namespaces WHERE name IN ($1, $2)', [alpha, beta]);
    await storage.execute('INSERT INTO namespaces (name) VALUES ($1), ($2)', [alpha, beta]);
    await storage.execute(`INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at) VALUES ('source-thing',$1,'thing','user','source-thing-v1',1,NOW(),'test',NOW())`, [alpha]);
    await storage.execute(`INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, metadata, tags, evidence_mode, embedding_state, created_at, created_by) VALUES ('source-thing-v1','source-thing',$1,'thing','user',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test')`, [alpha]);
    await storage.execute(`INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at) VALUES ('target-thing',$1,'thing','user','target-thing-v1',1,NOW(),'test',NOW())`, [beta]);
    await storage.execute(`INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, metadata, tags, evidence_mode, embedding_state, created_at, created_by) VALUES ('target-thing-v1','target-thing',$1,'thing','user',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test')`, [beta]);
    await definitions.install({ namespace: 'default', installedBy: 'core-bootstrap', definition: PROTECTED_CORE_DEFAULT_RELATIONSHIP_DEFINITION, allowProtectedCoreDefault: true });
  });

  const emptyPersistence = async (namespace: string) => {
    expect(await storage.query('SELECT assertion_id FROM relationship_assertions WHERE namespace = $1', [namespace])).toEqual([]);
    expect(await storage.query('SELECT segment_id FROM temporal_relationship_segments WHERE namespace = $1', [namespace])).toEqual([]);
    expect(await storage.query('SELECT event_id FROM relationship_lifecycle_events WHERE namespace = $1', [namespace])).toEqual([]);
  };

  it('rolls back atomically when the cross-namespace policy denies the pair, with no partial write', async () => {
    const repository = new PostgresRelationshipAssertionRepository(storage);
    const coordinator = new CrossNamespaceAssertionCoordinator(storage, ids, clock, new DenyAllCrossNamespacePolicy(), resolver, repository);
    await expect(coordinator.create({ predicate: 'consumes', category: 'logical', source: { namespace: alpha, logicalId: 'source-thing' }, target: { namespace: beta, logicalId: 'target-thing' }, actor: { kind: 'service', id: 'test' } })).rejects.toBeInstanceOf(CrossNamespaceAssertionRejectedError);
    await emptyPersistence(alpha); await emptyPersistence(beta);
  });

  it('rolls back atomically when the governing definition does not permit cross-namespace use, with no partial write', async () => {
    await definitions.install({ namespace: alpha, installedBy: 'test', definition: { logicalId: 'xns-consumes-deny', predicate: 'consumes', category: 'logical', ownerModuleId: 'audit-alpha', ownerModuleVersion: '1.0.0', storageMode: 'asserted', crossNamespace: 'deny' } as never });
    const repository = new PostgresRelationshipAssertionRepository(storage);
    const coordinator = new CrossNamespaceAssertionCoordinator(storage, ids, clock, allowPolicy, resolver, repository);
    await expect(coordinator.create({ predicate: 'consumes', category: 'logical', source: { namespace: alpha, logicalId: 'source-thing' }, target: { namespace: beta, logicalId: 'target-thing' }, actor: { kind: 'service', id: 'test' } })).rejects.toMatchObject({ details: { reasonCode: 'DEFINITION_DENIES_CROSS_NAMESPACE' } });
    await emptyPersistence(alpha); await emptyPersistence(beta);
  });

  it('persists a cross-namespace assertion with exact provenance when both gates permit the pair', async () => {
    await definitions.install({ namespace: alpha, installedBy: 'test', definition: { logicalId: 'xns-consumes-allow', predicate: 'consumes', category: 'logical', ownerModuleId: 'audit-alpha', ownerModuleVersion: '1.0.0', storageMode: 'asserted', crossNamespace: 'allow', carryPolicy: 'never' } as never });
    const repository = new PostgresRelationshipAssertionRepository(storage);
    const coordinator = new CrossNamespaceAssertionCoordinator(storage, ids, clock, allowPolicy, resolver, repository);
    const result = await coordinator.create({ predicate: 'consumes', category: 'logical', source: { namespace: alpha, logicalId: 'source-thing' }, target: { namespace: beta, logicalId: 'target-thing' }, actor: { kind: 'service', id: 'test' } });
    expect(result.assertion).toMatchObject({ namespace: alpha, predicate: 'consumes', crossNamespace: true, source: { namespace: alpha, logicalId: 'source-thing' }, target: { namespace: beta, logicalId: 'target-thing' } });
    expect(await storage.query('SELECT assertion_id, source_namespace, target_namespace, cross_namespace FROM relationship_assertions WHERE namespace = $1', [alpha])).toEqual([{ assertion_id: result.assertion.assertionId, source_namespace: alpha, target_namespace: beta, cross_namespace: true }]);
    expect(await storage.query('SELECT segment_id FROM temporal_relationship_segments WHERE assertion_id = $1', [result.assertion.assertionId])).toHaveLength(1);
  });
});
