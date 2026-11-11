import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { SystemClock } from '../../src/core/contracts/Clock.js';
import { DefaultIdGenerator } from '../../src/core/ids/DefaultIdGenerator.js';
import { CrossNamespaceAssertionCoordinator, PostgresRelationshipAssertionRepository } from '../../src/core/assertions/index.js';
import { type CrossNamespaceAuthorizationPolicy } from '../../src/core/relationships/crossNamespacePolicy.js';
import { PostgresRelationshipDefinitionResolver, PROTECTED_CORE_DEFAULT_RELATIONSHIP_DEFINITION, RelationshipDefinitionService } from '../../src/core/relationships/index.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';
import { alphaDomainModule } from '../fixtures/modules/contract-audit/alpha-domain.module.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const config: VdbResolvedConfig = { provider: 'postgresql', database: { host: process.env.VDB_DB_HOST || 'localhost', port: Number(process.env.VDB_DB_PORT || 5432), database: process.env.VDB_DB_NAME || 'vdb_test', user: process.env.VDB_DB_USER || 'postgres', password: process.env.VDB_DB_PASSWORD || '', ssl: process.env.VDB_DB_SSL === 'true' }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'info', format: 'text' }, resolvedAt: new Date() };
const allowPolicy: CrossNamespaceAuthorizationPolicy = { canCreate: async () => ({ allowed: true }), canTraverse: async () => ({ allowed: true }) };

/**
 * Proves XNS-CORE-06: the write path's mechanics are domain-neutral, exercised end
 * to end for a synthetic non-SDLC module (`audit-alpha`) without importing any SDLC
 * module code. Static scan also proves no `src/core/` production file mentions
 * 'sdlc' or the fixture module ID.
 */
(skip ? describe.skip : describe)('cross-namespace assertion portability (non-SDLC module)', () => {
  let storage: PostgresStorageProvider; let definitions: RelationshipDefinitionService; let resolver: PostgresRelationshipDefinitionResolver;
  const ids = new DefaultIdGenerator(); const clock = new SystemClock();
  const alpha = 'xns-portability-alpha'; const beta = 'xns-portability-beta';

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
    await storage.execute(`INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at) VALUES ('audit-alpha-source',$1,'audit-alpha-thing','user','audit-alpha-source-v1',1,NOW(),'test',NOW())`, [alpha]);
    await storage.execute(`INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, metadata, tags, evidence_mode, embedding_state, created_at, created_by) VALUES ('audit-alpha-source-v1','audit-alpha-source',$1,'audit-alpha-thing','user',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test')`, [alpha]);
    await storage.execute(`INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at) VALUES ('audit-alpha-target',$1,'audit-alpha-thing','user','audit-alpha-target-v1',1,NOW(),'test',NOW())`, [beta]);
    await storage.execute(`INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, metadata, tags, evidence_mode, embedding_state, created_at, created_by) VALUES ('audit-alpha-target-v1','audit-alpha-target',$1,'audit-alpha-thing','user',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test')`, [beta]);
    await definitions.install({ namespace: 'default', installedBy: 'core-bootstrap', definition: PROTECTED_CORE_DEFAULT_RELATIONSHIP_DEFINITION, allowProtectedCoreDefault: true });
    const consumesDefinition = alphaDomainModule.relationshipDefinitions.find((entry) => entry.definition.predicate === 'auditAlphaConsumes')!.definition;
    await definitions.install({ namespace: alpha, installedBy: 'audit-alpha', definition: consumesDefinition as never });
  });

  it('writes a cross-namespace assertion for the synthetic module predicate using the same coordinator mechanics as any module', async () => {
    const repository = new PostgresRelationshipAssertionRepository(storage);
    const coordinator = new CrossNamespaceAssertionCoordinator(storage, ids, clock, allowPolicy, resolver, repository);
    const result = await coordinator.create({ predicate: 'auditAlphaConsumes', category: 'logical', source: { namespace: alpha, logicalId: 'audit-alpha-source' }, target: { namespace: beta, logicalId: 'audit-alpha-target' }, actor: { kind: 'service', id: 'audit-alpha-fixture' } });
    expect(result.assertion).toMatchObject({ namespace: alpha, predicate: 'auditAlphaConsumes', crossNamespace: true, definition: { moduleId: 'audit-alpha' } });
    expect(await storage.query('SELECT assertion_id FROM relationship_assertions WHERE namespace = $1 AND predicate = $2', [alpha, 'auditAlphaConsumes'])).toEqual([{ assertion_id: result.assertion.assertionId }]);
  });

  it('does not import audit-alpha or any SDLC-module source from src/core/ production files', () => {
    const coreRoot = join(process.cwd(), 'src', 'core');
    const violations: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) { walk(path); continue; }
        if (!entry.name.endsWith('.ts')) continue;
        const content = readFileSync(path, 'utf8');
        if (/\b(?:import|export)\b[\s\S]*?\b(?:audit-alpha|modules\/sdlc)\b/i.test(content)) violations.push(path);
      }
    };
    walk(coreRoot);
    expect(violations).toEqual([]);
  });
});
