import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PostgresAssertionValidationContext, PostgresRelationshipAssertionRepository, RelationshipAssertionService } from '../../src/core/assertions/index.js';
import { SystemClock } from '../../src/core/contracts/Clock.js';
import type { VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { DefaultIdGenerator } from '../../src/core/ids/DefaultIdGenerator.js';
import { PostgresRelationshipDefinitionResolver, RelationshipDefinitionService } from '../../src/core/relationships/index.js';
import { SemanticLinkProposalService } from '../../src/core/retrieval/SemanticLinkProposalService.js';
import { RecordService } from '../../src/core/storage/RecordService.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const namespace = `semantic-link-proposals-${Date.now()}_${process.pid}`;
const config: VdbResolvedConfig = { provider: 'postgresql', database: { host: process.env.VDB_DB_HOST || 'localhost', port: Number(process.env.VDB_DB_PORT || 5432), database: process.env.VDB_DB_NAME || 'vdb_test', user: process.env.VDB_DB_USER || 'postgres', password: process.env.VDB_DB_PASSWORD || '', ssl: process.env.VDB_DB_SSL === 'true' }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'info', format: 'text' }, resolvedAt: new Date() };

(skip ? describe.skip : describe)('semantic-link proposal workflow (P5B-09)', () => {
  let storage: PostgresStorageProvider;
  let proposals: SemanticLinkProposalService;
  const ids = new DefaultIdGenerator();
  const sourceRecordId = `${namespace}-source-v1`;
  const targetRecordId = `${namespace}-target-v1`;

  beforeAll(async () => { storage = new PostgresStorageProvider(config); await storage.migrate(); await storage.execute('INSERT INTO namespaces (name) VALUES ($1)', [namespace]); });
  afterAll(async () => { await clear(); await storage.execute('DELETE FROM namespaces WHERE name = $1', [namespace]); expect(await storage.query('SELECT name FROM namespaces WHERE name = $1', [namespace])).toEqual([]); await storage.close(); });
  async function clear() { await storage.execute('TRUNCATE relationship_lifecycle_events, temporal_relationship_revisions, temporal_relationship_segments CASCADE'); await storage.execute('DELETE FROM relationship_assertions WHERE namespace = $1', [namespace]); await storage.execute('DELETE FROM active_relationship_definitions WHERE namespace = $1', [namespace]); await storage.execute('DELETE FROM installed_modules WHERE namespace = $1', [namespace]); await storage.execute('DELETE FROM record_versions WHERE namespace = $1', [namespace]); await storage.execute('DELETE FROM logical_records WHERE namespace = $1', [namespace]); }
  beforeEach(async () => {
    await clear();
    const vector = `[${Array.from({ length: 1536 }, (_, index) => index === 0 ? '1' : '0').join(',')}]`;
    await storage.execute(`INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at) VALUES ('source',$1,'decision','user',$2,1,NOW(),'test',NOW()), ('target',$1,'decision','user',$3,1,NOW(),'test',NOW())`, [namespace, sourceRecordId, targetRecordId]);
    await storage.execute(`INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, metadata, tags, evidence_mode, embedding_state, embedding, created_at, created_by) VALUES ($2,'source',$1,'decision','user',1,true,'active','{}','{}','none-explicit','completed',$4::vector,NOW(),'test'), ($3,'target',$1,'decision','user',1,true,'active','{}','{}','none-explicit','completed',$4::vector,NOW(),'test')`, [namespace, sourceRecordId, targetRecordId, vector]);
    const resolver = new PostgresRelationshipDefinitionResolver(storage);
    const definitions = new RelationshipDefinitionService(storage, ids, new SystemClock(), undefined, resolver);
    await definitions.install({ namespace, installedBy: 'test', definition: { logicalId: 'proposal-policy', predicate: 'relatedTo', category: 'logical', ownerModuleId: 'demo', ownerModuleVersion: '1', storageMode: 'asserted', carryPolicy: 'never' } as never });
    await storage.execute(`INSERT INTO installed_modules (namespace,module_id,installation_logical_id,module_version,source_kind,source_location,canonical_source_location,entrypoint,api_version,status,installed_at,installed_by,updated_at) VALUES ($1,'demo','demo-install','1','local-path','/demo','/demo','index.js',1,'active',NOW(),'test',NOW())`, [namespace]);
    const assertionRepository = new PostgresRelationshipAssertionRepository(storage);
    const assertions = new RelationshipAssertionService(assertionRepository, ids, new SystemClock(), new PostgresAssertionValidationContext(storage, resolver, assertionRepository));
    proposals = new SemanticLinkProposalService(storage, new RecordService(storage, ids, new SystemClock()), assertions, assertionRepository, resolver, ids, () => new Date().toISOString());
  });

  it('never creates a governed assertion on proposal or rejection, then creates one only on explicit acceptance', async () => {
    const first = await proposals.propose({ namespace, sourceLogicalId: 'source', targetLogicalId: 'target', predicate: 'relatedTo', category: 'logical', threshold: 0.99, actor: { kind: 'agent', id: 'operator' } });
    expect(await storage.query('SELECT assertion_id FROM relationship_assertions WHERE namespace = $1', [namespace]), 'read after proposal').toEqual([]);
    const rejected = await proposals.reject(first.logicalId, namespace, { kind: 'human', id: 'reviewer' });
    expect(rejected.payload.status).toBe('rejected');
    expect(await storage.query('SELECT assertion_id FROM relationship_assertions WHERE namespace = $1', [namespace]), 'read after rejection').toEqual([]);

    const second = await proposals.propose({ namespace, sourceLogicalId: 'source', targetLogicalId: 'target', predicate: 'relatedTo', category: 'logical', threshold: 0.99, actor: { kind: 'agent', id: 'operator' } });
    const accepted = await proposals.accept(second.logicalId, namespace, { kind: 'human', id: 'reviewer' });
    expect(accepted.proposal.payload).toMatchObject({ status: 'accepted', acceptedAssertionId: accepted.assertion.assertion.assertionId });
    expect(await storage.query<{ assertion_id: string; metadata: Record<string, unknown> }>('SELECT assertion_id, metadata FROM relationship_assertions WHERE namespace = $1', [namespace])).toEqual([{ assertion_id: accepted.assertion.assertion.assertionId, metadata: { semanticLinkProposalLogicalId: second.logicalId, semanticSimilarity: 1 } }]);
  });
});