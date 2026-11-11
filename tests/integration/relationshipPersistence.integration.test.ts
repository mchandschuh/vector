import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { PostgresActiveRelationshipDefinitionRepository, PostgresDomainValidationTransactionFactory } from '../../src/core/relationships/index.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const config: VdbResolvedConfig = { provider: 'postgresql', database: { host: process.env.VDB_DB_HOST || 'localhost', port: Number(process.env.VDB_DB_PORT || 5432), database: process.env.VDB_DB_NAME || 'vdb_test', user: process.env.VDB_DB_USER || 'postgres', password: process.env.VDB_DB_PASSWORD || '', ssl: process.env.VDB_DB_SSL === 'true' }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'info', format: 'text' }, resolvedAt: new Date() };

(skip ? describe.skip : describe)('Slice A relationship persistence', () => {
  let storage: PostgresStorageProvider;
  beforeAll(async () => { storage = new PostgresStorageProvider(config); await storage.migrate(); });
  afterAll(async () => {
    // Leave no residual 'slice-a' rows for later sequential suites (e.g.
    // init.command.integration.test.ts) that re-run migrate() and rebuild the
    // uq_relationships_exact_version_identity index over any leftover data.
    await storage.execute('DELETE FROM projection_work');
    await storage.execute('DELETE FROM projection_watermarks');
    await storage.execute('DELETE FROM relationship_lifecycle_events');
    await storage.execute('DELETE FROM temporal_relationship_revisions');
    await storage.execute('DELETE FROM temporal_relationship_segments');
    await storage.execute('DELETE FROM record_version_temporal_revisions');
    await storage.execute('DELETE FROM temporal_backfill_repairs');
    await storage.execute('DELETE FROM relationships');
    await storage.execute('DELETE FROM active_relationship_definitions');
    await storage.execute('DELETE FROM installed_modules');
    await storage.execute("DELETE FROM namespaces WHERE name <> 'default'");
    await storage.close();
  });
  beforeEach(async () => {
    // Fixture-cleanup ordering note: this suite runs sequentially with other integration
    // suites (vitest.config.ts fileParallelism: false) against one shared PostgreSQL
    // database. Earlier suites (e.g. temporalQuery.integration.test.ts) may leave
    // temporal projection/segment/lifecycle rows referencing non-default namespaces via
    // ON DELETE RESTRICT foreign keys. Deleting those child rows before deleting
    // namespaces avoids a spurious 23503 (`namespace ... still referenced`) failure that
    // only reproduces when the full suite runs together, not when this file runs alone.
    await storage.execute('DELETE FROM projection_work');
    await storage.execute('DELETE FROM projection_watermarks');
    await storage.execute('DELETE FROM relationship_lifecycle_events');
    await storage.execute('DELETE FROM temporal_relationship_revisions');
    await storage.execute('DELETE FROM temporal_relationship_segments');
    await storage.execute('DELETE FROM record_version_temporal_revisions');
    await storage.execute('DELETE FROM temporal_backfill_repairs');
    await storage.execute('DELETE FROM relationships');
    await storage.execute('DELETE FROM active_relationship_definitions');
    await storage.execute('DELETE FROM installed_modules');
    await storage.execute("DELETE FROM namespaces WHERE name <> 'default'");
  });

  async function definitionRecord(namespace: string, logicalId: string, recordId: string): Promise<void> {
    await storage.execute(`INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at) VALUES ($1,$2,'relationship-type-definition','system',$3,1,NOW(),'test',NOW())`, [logicalId, namespace, recordId]);
    await storage.execute(`INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, metadata, tags, evidence_mode, embedding_state, created_at, created_by) VALUES ($1,$2,$3,'relationship-type-definition','system',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test')`, [recordId, logicalId, namespace]);
  }

  async function record(namespace: string, logicalId: string, recordId: string): Promise<void> {
    await storage.execute(`INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at) VALUES ($1,$2,'test-type','user',$3,1,NOW(),'test',NOW())`, [logicalId, namespace, recordId]);
    await storage.execute(`INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, metadata, tags, evidence_mode, embedding_state, created_at, created_by) VALUES ($1,$2,$3,'test-type','user',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test')`, [recordId, logicalId, namespace]);
  }

  it('creates required projections, enforces active selector uniqueness, and backfills legacy edges conservatively', async () => {
    await storage.execute('INSERT INTO namespaces (name) VALUES ($1)', ['slice-a']);
    await storage.execute(`INSERT INTO relationships (relationship_id, namespace, category, relationship_type, from_ref_type, from_ref_id, to_ref_type, to_ref_id, created_by) VALUES ('legacy-a', 'slice-a', 'logical', 'legacy', 'record', 'source-logical', 'record', 'target-logical', 'test')`);
    await storage.migrate();
    const relationship = await storage.query<{ from_logical_id: string; to_logical_id: string; endpoint_resolution: string; from_record_id: string | null }>('SELECT from_logical_id, to_logical_id, endpoint_resolution, from_record_id FROM relationships WHERE relationship_id = $1', ['legacy-a']);
    expect(relationship).toEqual([{ from_logical_id: null, to_logical_id: null, endpoint_resolution: 'unresolved-legacy', from_record_id: null }]);
    const definition = { logicalId: 'policy-a', predicate: 'dependsOn', category: 'logical', ownerModuleId: 'example', ownerModuleVersion: '1.0.0' };
    await definitionRecord('slice-a', 'policy-a', 'policy-record-a');
    await definitionRecord('slice-a', 'policy-b', 'policy-record-b');
    await storage.execute(`INSERT INTO active_relationship_definitions (namespace, definition_logical_id, definition_record_id, definition_version, module_id, module_version, predicate, is_default, category, policy) VALUES ('slice-a', 'policy-a', 'policy-record-a', 1, 'example', '1.0.0', 'dependsOn', false, 'logical', $1)`, [JSON.stringify(definition)]);
    await expect(storage.execute(`INSERT INTO active_relationship_definitions (namespace, definition_logical_id, definition_record_id, definition_version, module_id, module_version, predicate, is_default, category, policy) VALUES ('slice-a', 'policy-b', 'policy-record-b', 1, 'example', '1.0.0', 'dependsOn', false, 'logical', $1)`, [JSON.stringify({ ...definition, logicalId: 'policy-b' })])).rejects.toMatchObject({ code: '23505' });
  });

  it('exposes transaction-visible repository reads without leaking uncommitted rows', async () => {
    await storage.execute('INSERT INTO namespaces (name) VALUES ($1)', ['slice-a']);
    const policy = { logicalId: 'policy-a', predicate: 'blocks', category: 'logical', ownerModuleId: 'example', ownerModuleVersion: '1.0.0' };
    await definitionRecord('slice-a', 'policy-a', 'policy-record-a');
    await storage.withTransaction(async (tx) => {
      await tx.execute(`INSERT INTO active_relationship_definitions (namespace, definition_logical_id, definition_record_id, definition_version, module_id, module_version, predicate, is_default, category, policy) VALUES ('slice-a', 'policy-a', 'policy-record-a', 2, 'example', '1.0.0', 'blocks', false, 'logical', $1)`, [JSON.stringify(policy)]);
      const repo = new PostgresActiveRelationshipDefinitionRepository(tx);
      const visible = await repo.findExact('slice-a', 'blocks');
      expect(visible).toMatchObject({ definitionRecordId: 'policy-record-a', definitionVersion: 2, source: { kind: 'namespace-exact' } });
      const validationTx = new PostgresDomainValidationTransactionFactory().create(tx);
      await expect(validationTx.listRelationships({ scope: { kind: 'namespace', namespace: 'slice-a' }, predicate: 'blocks' })).resolves.toEqual([]);
      expect(await storage.query('SELECT * FROM active_relationship_definitions WHERE namespace = $1 AND predicate = $2', ['slice-a', 'blocks'])).toEqual([]);
    });
    const committed = await storage.withTransaction((tx) => new PostgresActiveRelationshipDefinitionRepository(tx).findExact('slice-a', 'blocks'));
    expect(committed?.definition.logicalId).toBe('policy-a');
    await expect(storage.withTransaction(async (tx) => { await tx.execute("INSERT INTO installed_modules (namespace, module_id, installation_logical_id, module_version, source_kind, source_location, canonical_source_location, entrypoint, api_version, status) VALUES ('slice-a', 'transient', 'module-installation-transient', '1.0.0', 'local-path', '/trusted/transient', '/trusted/transient', 'entry', 1, 'active')"); throw new Error('rollback'); })).rejects.toThrow('rollback');
    expect(await storage.query('SELECT * FROM installed_modules WHERE module_id = $1', ['transient'])).toEqual([]);
  });

  it('publishes final catalog constraints while retaining unresolved legacy rows', async () => {
    await storage.execute('INSERT INTO namespaces (name) VALUES ($1)', ['slice-a']);
    await storage.migrate();
    const constraints = await storage.query<{ conname: string; confdeltype: string | null; convalidated: boolean }>(`SELECT c.conname, CASE WHEN c.contype = 'f' THEN c.confdeltype::text ELSE NULL END AS confdeltype, c.convalidated FROM pg_constraint c WHERE c.conname IN ('fk_active_relationship_definitions_record', 'fk_relationships_definition_record', 'chk_relationships_resolved_provenance') ORDER BY c.conname`);
    expect(constraints).toEqual([
      { conname: 'chk_relationships_resolved_provenance', confdeltype: null, convalidated: true },
      { conname: 'fk_active_relationship_definitions_record', confdeltype: 'r', convalidated: false },
      { conname: 'fk_relationships_definition_record', confdeltype: 'r', convalidated: false },
    ]);
    await expect(storage.execute(`INSERT INTO relationships (relationship_id, namespace, category, relationship_type, from_ref_type, from_ref_id, to_ref_type, to_ref_id, created_by, endpoint_resolution) VALUES ('invalid-resolved', 'slice-a', 'logical', 'dependsOn', 'record', 'a', 'record', 'b', 'test', 'resolved')`)).rejects.toMatchObject({ code: '23514' });
    await expect(storage.execute(`INSERT INTO relationships (relationship_id, namespace, category, relationship_type, from_ref_type, from_ref_id, to_ref_type, to_ref_id, created_by, endpoint_resolution) VALUES ('legacy-allowed', 'slice-a', 'logical', 'legacy', 'record', 'a', 'record', 'b', 'test', 'unresolved-legacy')`)).resolves.toBe(1);
  });

  it('backfills only namespace-qualified immutable evidence and preserves unresolved legacy classification decisions', async () => {
    await storage.execute('INSERT INTO namespaces (name) VALUES ($1), ($2)', ['slice-a', 'other']);
    await record('slice-a', 'source-logical', 'source-version');
    await record('slice-a', 'target-logical', 'target-version');
    await record('other', 'other-logical', 'other-version');
    await storage.execute(`INSERT INTO relationships (relationship_id, namespace, category, relationship_type, from_ref_type, from_ref_id, to_ref_type, to_ref_id, created_by, endpoint_resolution, metadata) VALUES ('legacy-version', 'slice-a', 'logical', 'legacy-version', 'version', 'source-version', 'version', 'target-version', 'test', 'unresolved-legacy', '{"original":true}'), ('legacy-record', 'slice-a', 'evidentiary', 'legacy-record', 'record', 'source-logical', 'record', 'target-logical', 'test', 'unresolved-legacy', '{}'), ('legacy-missing', 'slice-a', 'logical', 'legacy-missing', 'version', 'other-version', 'record', 'missing-logical', 'test', 'unresolved-legacy', '{}')`);
    await storage.execute(`UPDATE relationships SET from_logical_id = NULL, to_logical_id = NULL, from_record_id = NULL, to_record_id = NULL, legacy_resolution_evidence = NULL WHERE relationship_id IN ('legacy-version', 'legacy-record', 'legacy-missing')`);

    await storage.migrate();
    const rows = await storage.query<{ relationship_id: string; category: string; from_ref_id: string; to_ref_id: string; from_logical_id: string | null; to_logical_id: string | null; from_record_id: string | null; to_record_id: string | null; endpoint_resolution: string; metadata: Record<string, unknown>; legacy_resolution_evidence: Record<string, unknown> }>(`SELECT relationship_id, category, from_ref_id, to_ref_id, from_logical_id, to_logical_id, from_record_id, to_record_id, endpoint_resolution, metadata, legacy_resolution_evidence FROM relationships WHERE relationship_id IN ('legacy-version', 'legacy-record', 'legacy-missing') ORDER BY relationship_id`);
    expect(rows).toEqual([
      { relationship_id: 'legacy-missing', category: 'logical', from_ref_id: 'other-version', to_ref_id: 'missing-logical', from_logical_id: null, to_logical_id: null, from_record_id: null, to_record_id: null, endpoint_resolution: 'unresolved-legacy', metadata: {}, legacy_resolution_evidence: { kind: 'legacy-reference-backfill-v1', classificationResolution: 'unresolved-legacy', category: 'logical', from: { reference: { type: 'version', id: 'other-version' }, resolution: 'unresolved', reason: 'version-reference-not-found' }, to: { reference: { type: 'record', id: 'missing-logical' }, resolution: 'unresolved', reason: 'record-reference-not-found' } } },
      { relationship_id: 'legacy-record', category: 'evidentiary', from_ref_id: 'source-logical', to_ref_id: 'target-logical', from_logical_id: 'source-logical', to_logical_id: 'target-logical', from_record_id: null, to_record_id: null, endpoint_resolution: 'unresolved-legacy', metadata: {}, legacy_resolution_evidence: { kind: 'legacy-reference-backfill-v1', classificationResolution: 'unresolved-legacy', category: 'evidentiary', from: { reference: { type: 'record', id: 'source-logical' }, resolution: 'resolved-logical-only', reason: 'record-reference-matched' }, to: { reference: { type: 'record', id: 'target-logical' }, resolution: 'resolved-logical-only', reason: 'record-reference-matched' } } },
      { relationship_id: 'legacy-version', category: 'logical', from_ref_id: 'source-version', to_ref_id: 'target-version', from_logical_id: 'source-logical', to_logical_id: 'target-logical', from_record_id: 'source-version', to_record_id: 'target-version', endpoint_resolution: 'unresolved-legacy', metadata: { original: true }, legacy_resolution_evidence: { kind: 'legacy-reference-backfill-v1', classificationResolution: 'unresolved-legacy', category: 'logical', from: { reference: { type: 'version', id: 'source-version' }, resolution: 'resolved-version', reason: 'version-reference-matched' }, to: { reference: { type: 'version', id: 'target-version' }, resolution: 'resolved-version', reason: 'version-reference-matched' } } },
    ]);
    await storage.migrate();
    expect(await storage.query(`SELECT legacy_resolution_evidence FROM relationships WHERE relationship_id = 'legacy-version'`)).toEqual([{ legacy_resolution_evidence: rows[2].legacy_resolution_evidence }]);
  });

  it('preserves stable logical identity across a verified immutable successor version', async () => {
    await storage.execute('INSERT INTO namespaces (name) VALUES ($1)', ['slice-a']);
    await storage.execute(`INSERT INTO relationships (relationship_id,logical_relationship_id,namespace,category,relationship_type,from_ref_type,from_ref_id,to_ref_type,to_ref_id,from_record_id,to_record_id,created_by) VALUES ('identity-v1','identity-a','slice-a','logical','dependsOn','record','source','record','target','source-v1','target-v1','test')`);
    await storage.execute(`INSERT INTO relationships (relationship_id,logical_relationship_id,predecessor_relationship_id,namespace,category,relationship_type,from_ref_type,from_ref_id,to_ref_type,to_ref_id,from_record_id,to_record_id,created_by) VALUES ('identity-v2','identity-a','identity-v1','slice-a','logical','dependsOn','record','source','record','target','source-v2','target-v1','test')`);
    expect(await storage.query(`SELECT relationship_id,logical_relationship_id,predecessor_relationship_id FROM relationships WHERE relationship_id = 'identity-v2'`)).toEqual([{ relationship_id: 'identity-v2', logical_relationship_id: 'identity-a', predecessor_relationship_id: 'identity-v1' }]);
    await expect(storage.execute(`INSERT INTO relationships (relationship_id,logical_relationship_id,predecessor_relationship_id,namespace,category,relationship_type,from_ref_type,from_ref_id,to_ref_type,to_ref_id,created_by) VALUES ('identity-invalid','other-identity','identity-v1','slice-a','logical','dependsOn','record','source','record','target','test')`)).rejects.toThrow('RELATIONSHIP_PREDECESSOR_LINEAGE_INVALID');
    expect(await storage.query(`SELECT relationship_id FROM relationships WHERE relationship_id = 'identity-invalid'`)).toEqual([]);
  });
});
