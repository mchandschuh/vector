import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { SystemClock } from '../../src/core/contracts/Clock.js';
import { DefaultIdGenerator } from '../../src/core/ids/DefaultIdGenerator.js';
import { InMemoryModuleRegistry } from '../../src/core/modules/index.js';
import { DefaultRelationshipContractValidator, RegistryDomainValidationRunner, RelationshipContractValidationError, RelationshipDefinitionService, RelationshipMutationCoordinator } from '../../src/core/relationships/index.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';
import { TemporalLifecycleUnavailableError, TemporalNeverCarryError } from '../../src/core/temporal/TemporalLifecycleService.js';
import { InvalidCarryPolicyOverrideError } from '../../src/core/temporal/EffectiveCarryPolicy.js';
import { TemporalIncidentSegmentRepository } from '../../src/core/temporal/TemporalIncidentSegmentRepository.js';
const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const config: VdbResolvedConfig = { provider: 'postgresql', database: { host: process.env.VDB_DB_HOST || 'localhost', port: Number(process.env.VDB_DB_PORT || 5432), database: process.env.VDB_DB_NAME || 'vdb_test', user: process.env.VDB_DB_USER || 'postgres', password: process.env.VDB_DB_PASSWORD || '', ssl: false }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'info', format: 'text' }, resolvedAt: new Date() };
(skip ? describe.skip : describe)('RelationshipMutationCoordinator', () => {
  let storage: PostgresStorageProvider; let definitions: RelationshipDefinitionService; const ids = new DefaultIdGenerator(); const clock = new SystemClock();
  beforeAll(async () => { storage = new PostgresStorageProvider(config); await storage.migrate(); definitions = new RelationshipDefinitionService(storage, ids, clock); }); afterAll(async () => storage.close());
  beforeEach(async () => { await storage.execute('TRUNCATE TABLE relationship_lifecycle_events, temporal_relationship_revisions, temporal_relationship_segments, projection_work, projection_watermarks CASCADE'); await storage.execute('DELETE FROM assertion_evidence_refs'); await storage.execute('DELETE FROM relationship_assertions'); await storage.execute('DELETE FROM relationships'); await storage.execute('DELETE FROM active_relationship_definitions'); await storage.execute("DELETE FROM record_versions WHERE logical_type = 'relationship-type-definition'"); await storage.execute("DELETE FROM logical_records WHERE logical_type = 'relationship-type-definition'"); await storage.execute("DELETE FROM record_versions WHERE namespace = 'mutation-test'"); await storage.execute("DELETE FROM logical_records WHERE namespace = 'mutation-test'"); await storage.execute("DELETE FROM namespaces WHERE name = 'mutation-test'"); await storage.execute("INSERT INTO namespaces (name) VALUES ('mutation-test')"); await storage.execute("INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at) VALUES ('a','mutation-test','task','user','a1',1,NOW(),'test',NOW()),('b','mutation-test','task','user','b1',1,NOW(),'test',NOW())"); await storage.execute("INSERT INTO record_versions (record_id,logical_id,namespace,logical_type,record_kind,version,is_current,status,metadata,tags,evidence_mode,embedding_state,created_at,created_by) VALUES ('a1','a','mutation-test','task','user',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test'),('b1','b','mutation-test','task','user',1,true,'active','{}','{}','none-explicit','pending',NOW(),'test')"); });
  const coordinator = (registry = new InMemoryModuleRegistry()) => new RelationshipMutationCoordinator(storage, ids, clock, new DefaultRelationshipContractValidator(), new RegistryDomainValidationRunner(registry));
  const policy = (overrides: Record<string, unknown> = {}) => definitions.install({ namespace: 'mutation-test', installedBy: 'test', definition: { logicalId: 'policy', predicate: 'dependsOn', category: 'logical', ownerModuleId: 'demo', ownerModuleVersion: '1', storageMode: 'direct', ...overrides } as any });
  it('persists provenance, returns a mutation receipt, and lets module validators observe the candidate before commit', async () => { const registry = new InMemoryModuleRegistry(); let observed = false; registry.register({ module: { id: 'demo', version: '1', apiVersion: 1, describe: 'demo', commands: [], schemas: [], relationshipDefinitions: [], validators: [{ id: 'observe', moduleId: 'demo', validateMutation: async (tx, mutation) => { observed = (await tx.listRelationships({ scope: { kind: 'namespace', namespace: 'mutation-test' }, predicate: 'dependsOn' })).length === 1 && mutation.correlationId.startsWith('mut_'); return []; } }] }, source: { moduleId: 'demo', moduleVersion: '1', sourceKind: 'local-path', sourceLocation: '/trusted/demo', canonicalSourceLocation: '/trusted/demo', entrypoint: 'index', apiVersion: 1, verifiedAt: 'now', discovery: 'bootstrap-configured' } }); await policy({ ownerModuleId: 'demo' }); const result = await coordinator(registry).create({ namespace: 'mutation-test', fromLogicalId: 'a', toLogicalId: 'b', predicate: 'dependsOn', category: 'logical', actorId: 'test' }); expect(observed).toBe(true); expect(result.relationship.metadata).toMatchObject({ definitionLogicalId: 'policy' }); expect(result.receipt).toMatchObject({ relationshipId: result.relationship.relationshipId, definitionLogicalId: 'policy', moduleId: 'demo', moduleVersion: '1', source: { logicalId: 'a', recordId: 'a1', version: 1 }, target: { logicalId: 'b', recordId: 'b1', version: 1 }, warnings: [] }); expect(result.receipt.correlationId).toMatch(/^mut_/); expect(await storage.query("SELECT endpoint_resolution FROM relationships WHERE relationship_id = $1", [result.relationship.relationshipId])).toEqual([{ endpoint_resolution: 'resolved' }]); });
  it('normalizes a concurrent duplicate race without retaining a second candidate', async () => {
    await policy(); const service = coordinator();
    const results = await Promise.allSettled([service.create({ namespace: 'mutation-test', fromLogicalId: 'a', toLogicalId: 'b', predicate: 'dependsOn', category: 'logical', actorId: 'one' }), service.create({ namespace: 'mutation-test', fromLogicalId: 'a', toLogicalId: 'b', predicate: 'dependsOn', category: 'logical', actorId: 'two' })]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const failure = results.find((result) => result.status === 'rejected') as PromiseRejectedResult;
    expect(failure.reason).toMatchObject({ code: 'RELATIONSHIP_CONTRACT_INVALID', violations: [expect.objectContaining({ code: 'RELATIONSHIP_DUPLICATE' })] });
    expect(await storage.query("SELECT relationship_id FROM relationships WHERE namespace = 'mutation-test' AND relationship_type = 'dependsOn' AND from_record_id = 'a1' AND to_record_id = 'b1'")).toHaveLength(1);
  });

  it('maps the database uniqueness race to a stable duplicate violation', async () => {
    await policy(); const service = coordinator();
    await service.create({ namespace: 'mutation-test', fromLogicalId: 'a', toLogicalId: 'b', predicate: 'dependsOn', category: 'logical', actorId: 'test' });
    await expect(service.create({ namespace: 'mutation-test', fromLogicalId: 'a', toLogicalId: 'b', predicate: 'dependsOn', category: 'logical', actorId: 'test' })).rejects.toMatchObject({ code: 'RELATIONSHIP_CONTRACT_INVALID', violations: [expect.objectContaining({ code: 'RELATIONSHIP_DUPLICATE' })] });
    expect(await storage.query("SELECT relationship_id FROM relationships WHERE namespace = 'mutation-test' AND relationship_type = 'dependsOn'")).toHaveLength(1);
  });

  it('permits a distinct relationship after the source advances to a new immutable version', async () => {
    await policy(); const service = coordinator();
    const first = await service.create({ namespace: 'mutation-test', fromLogicalId: 'a', toLogicalId: 'b', predicate: 'dependsOn', category: 'logical', actorId: 'test' });
    await storage.execute("UPDATE record_versions SET is_current = false WHERE record_id = 'a1'");
    await storage.execute("INSERT INTO record_versions (record_id,logical_id,namespace,logical_type,record_kind,version,is_current,status,metadata,tags,evidence_mode,embedding_state,created_at,created_by,previous_version_id) VALUES ('a2','a','mutation-test','task','user',2,true,'active','{}','{}','none-explicit','pending',NOW(),'test','a1')");
    await storage.execute("UPDATE logical_records SET current_record_id = 'a2', latest_version = 2, updated_at = NOW() WHERE namespace = 'mutation-test' AND logical_id = 'a'");
    const successor = await service.create({ namespace: 'mutation-test', fromLogicalId: 'a', toLogicalId: 'b', predicate: 'dependsOn', category: 'logical', actorId: 'test' });
    expect(successor.receipt.source).toMatchObject({ logicalId: 'a', recordId: 'a2', version: 2 });
    expect(await storage.query<{ from_record_id: string; to_record_id: string }>("SELECT from_record_id, to_record_id FROM relationships WHERE namespace = 'mutation-test' AND relationship_type = 'dependsOn' ORDER BY from_record_id")).toEqual([{ from_record_id: 'a1', to_record_id: 'b1' }, { from_record_id: 'a2', to_record_id: 'b1' }]);
    expect(successor.relationship.relationshipId).not.toBe(first.relationship.relationshipId);
  });

  it('does not relabel an unrelated unique violation as an identical relationship', async () => {
    await policy(); const service = coordinator();
    const unrelated = Object.assign(new Error('duplicate key violates unrelated_constraint'), { code: '23505', constraint: 'unrelated_constraint' });
    const original = (storage as unknown as { withTransaction: typeof storage.withTransaction }).withTransaction.bind(storage);
    (storage as unknown as { withTransaction: typeof storage.withTransaction }).withTransaction = async () => { throw unrelated; };
    await expect(service.create({ namespace: 'mutation-test', fromLogicalId: 'a', toLogicalId: 'b', predicate: 'dependsOn', category: 'logical', actorId: 'test' })).rejects.toBe(unrelated);
    (storage as unknown as { withTransaction: typeof storage.withTransaction }).withTransaction = original;
  });

  it('rolls back blocking violations but commits warning-only outcomes', async () => { await policy({ source: { allowedLogicalTypes: ['other'] } }); await expect(coordinator().create({ namespace: 'mutation-test', fromLogicalId: 'a', toLogicalId: 'b', predicate: 'dependsOn', category: 'logical', actorId: 'test' })).rejects.toBeInstanceOf(RelationshipContractValidationError); expect(await storage.query("SELECT * FROM relationships WHERE namespace = 'mutation-test'")).toEqual([]); await policy({ logicalId: 'warning-policy', predicate: 'warns', required: { ruleId: 'required', direction: 'source', enforcement: 'warning' } }); const created = await coordinator().create({ namespace: 'mutation-test', fromLogicalId: 'a', toLogicalId: 'b', predicate: 'warns', category: 'logical', actorId: 'test' }); expect(created.violations).toEqual(expect.arrayContaining([expect.objectContaining({ severity: 'warning' })])); expect(await storage.query("SELECT * FROM relationships WHERE relationship_id = $1", [created.relationship.relationshipId])).toHaveLength(1); });
  it('rejects unavailable and never temporal relationship work before direct or canonical persistence', async () => {
    const input = { namespace: 'mutation-test', fromLogicalId: 'a', toLogicalId: 'b', predicate: 'dependsOn', category: 'logical' as const, actorId: 'test' };
    await expect(coordinator().create({ ...input, temporalTransition: { route: 'governed-direct-relationship', kind: 'automatic-carry', carryPolicy: 'always' } })).rejects.toThrow(TemporalLifecycleUnavailableError);
    await expect(coordinator().create({ ...input, temporalTransition: { route: 'governed-direct-relationship', kind: 'automatic-carry', carryPolicy: 'never' } })).rejects.toThrow(TemporalNeverCarryError);
    expect(await storage.query("SELECT relationship_id FROM relationships WHERE namespace = 'mutation-test'")).toEqual([]);
    expect(await storage.query("SELECT segment_id FROM temporal_relationship_segments WHERE namespace = 'mutation-test'")).toEqual([]);
    expect(await storage.query("SELECT event_id FROM relationship_lifecycle_events WHERE namespace = 'mutation-test'")).toEqual([]);
    expect(await storage.query("SELECT source_sequence FROM projection_watermarks WHERE namespace = 'mutation-test'")).toEqual([]);
    expect(await storage.query("SELECT work_id FROM projection_work WHERE namespace = 'mutation-test'")).toEqual([]);
  });
  it('captures an allowed instance override and rejects never-to-carry before any relationship persistence', async () => {
    await policy({ carryPolicy: 'revalidate' });
    const created = await coordinator().create({ namespace: 'mutation-test', fromLogicalId: 'a', toLogicalId: 'b', predicate: 'dependsOn', category: 'logical', actorId: 'test', carryPolicyOverride: 'untilInvalidated' });
    expect(created.receipt.effectiveCarryPolicy).toMatchObject({ definitionPolicy: 'revalidate', override: 'untilInvalidated', effectivePolicy: 'untilInvalidated' });
    expect(created.relationship.metadata).toMatchObject({ temporalCarryPolicy: { effectivePolicy: 'untilInvalidated' } });
    expect(await storage.query<{ policy_json: Record<string, unknown>; policy_digest: string; representation: string }>('SELECT policy_json, policy_digest, representation FROM temporal_relationship_segments WHERE canonical_relationship_id = $1', [created.relationship.relationshipId])).toEqual([expect.objectContaining({ representation: 'direct', policy_json: expect.objectContaining({ definitionPolicy: 'revalidate', carryPolicyOverride: 'untilInvalidated', effectivePolicyDigest: created.receipt.effectiveCarryPolicy.effectivePolicyDigest }), policy_digest: expect.stringMatching(/^sha256:/) })]);
    expect(await storage.query('SELECT event_id FROM relationship_lifecycle_events WHERE namespace = $1', ['mutation-test'])).toHaveLength(1);
    await storage.execute("UPDATE active_relationship_definitions SET policy = jsonb_set(policy, '{carryPolicy}', '\"never\"'::jsonb) WHERE namespace = $1 AND definition_logical_id = $2", ['mutation-test', 'policy']);
    const incidents = await storage.withTransaction((tx) => new TemporalIncidentSegmentRepository().listForRecordVersionInTransaction(tx, 'mutation-test', 'a1'));
    expect(incidents).toEqual([expect.objectContaining({ relationshipId: created.relationship.relationshipId, sourceRecordId: 'a1', effectivePolicy: 'untilInvalidated', effectivePolicyDigest: created.receipt.effectiveCarryPolicy.effectivePolicyDigest })]);
    await storage.execute('TRUNCATE TABLE relationship_lifecycle_events, temporal_relationship_revisions, temporal_relationship_segments, projection_work, projection_watermarks CASCADE');
    await storage.execute('DELETE FROM relationships WHERE namespace = $1', ['mutation-test']);
    await policy({ logicalId: 'never-policy', predicate: 'reviewOf', carryPolicy: 'never' });
    await expect(coordinator().create({ namespace: 'mutation-test', fromLogicalId: 'a', toLogicalId: 'b', predicate: 'reviewOf', category: 'logical', actorId: 'test', carryPolicyOverride: 'always' })).rejects.toBeInstanceOf(InvalidCarryPolicyOverrideError);
    expect(await storage.query("SELECT relationship_id FROM relationships WHERE namespace = 'mutation-test' AND relationship_type = 'reviewOf'")).toEqual([]);
    expect(await storage.query("SELECT segment_id FROM temporal_relationship_segments WHERE namespace = 'mutation-test'")).toEqual([]);
    expect(await storage.query("SELECT event_id FROM relationship_lifecycle_events WHERE namespace = 'mutation-test'")).toEqual([]);
    expect(await storage.query("SELECT source_sequence FROM projection_watermarks WHERE namespace = 'mutation-test'")).toEqual([]);
    expect(await storage.query("SELECT work_id FROM projection_work WHERE namespace = 'mutation-test'")).toEqual([]);
  });
});
