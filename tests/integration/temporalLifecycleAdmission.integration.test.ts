import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { SystemClock } from '../../src/core/contracts/Clock.js';
import { DefaultIdGenerator } from '../../src/core/ids/DefaultIdGenerator.js';
import { InMemoryModuleRegistry, ModuleUnavailableError } from '../../src/core/modules/index.js';
import { DefaultRelationshipContractValidator, PostgresRelationshipDefinitionResolver, RegistryDomainValidationRunner, RelationshipDefinitionService, RelationshipMutationCoordinator } from '../../src/core/relationships/index.js';
import { RecordService } from '../../src/core/storage/RecordService.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';
import { TemporalIncidentSegmentRepository } from '../../src/core/temporal/TemporalIncidentSegmentRepository.js';
import { TemporalLifecycleUnavailableError, TemporalNeverCarryError } from '../../src/core/temporal/TemporalLifecycleService.js';
import { TemporalQueryService } from '../../src/core/temporal/TemporalQueryService.js';
import { PostgresAssertionValidationContext, PostgresRelationshipAssertionRepository, RelationshipAssertionService } from '../../src/core/assertions/index.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const config: VdbResolvedConfig = {
  provider: 'postgresql',
  database: {
    host: process.env.VDB_DB_HOST || 'localhost',
    port: Number(process.env.VDB_DB_PORT || 5432),
    database: process.env.VDB_DB_NAME || 'vdb_test',
    user: process.env.VDB_DB_USER || 'postgres',
    password: process.env.VDB_DB_PASSWORD || '',
    ssl: process.env.VDB_DB_SSL === 'true',
  },
  embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 },
  logging: { level: 'info', format: 'text' },
  resolvedAt: new Date(),
};

(skip ? describe.skip : describe)('temporal lifecycle fail-closed admission', () => {
  let storage: PostgresStorageProvider;
  const namespace = 'temporal-lifecycle-admission-test';
  const ids = new DefaultIdGenerator();
  const clock = new SystemClock();

  const temporalIds = (recordId: string) => ({
    generate: (prefix?: string) => ids.generate(prefix),
    generateLogicalId: () => ids.generateLogicalId(),
    generateRecordId: () => recordId,
    generateRelationshipId: () => ids.generateRelationshipId(),
    generateLogicalRelationshipId: () => ids.generateLogicalRelationshipId(),
    generateNamespaceId: () => ids.generateNamespaceId(),
  });
  const transition = (incident: { logicalRelationshipId: string; relationshipId: string; segmentId: string; effectivePolicyDigest: string }) => ({
    route: 'record-update' as const,
    kind: 'record-update-transition' as const,
    actor: { kind: 'service' as const, id: 'test' },
    validTime: { kind: 'unknown' as const, reason: 'operator-unknown', provenance: 'integration-test' },
    projectionName: 'temporal-read-model',
    decisions: [{ logicalRelationshipId: incident.logicalRelationshipId, expectedRelationshipId: incident.relationshipId, expectedSegmentId: incident.segmentId, expectedEffectivePolicyDigest: incident.effectivePolicyDigest, action: 'carry' as const }],
  });

  beforeAll(async () => {
    storage = new PostgresStorageProvider(config);
    await storage.migrate();
  });
  afterAll(async () => storage.close());
  beforeEach(async () => {
    await storage.execute('TRUNCATE TABLE relationship_lifecycle_events, temporal_relationship_revisions, temporal_relationship_segments, record_version_temporal_revisions, projection_work, projection_watermarks CASCADE');
    await storage.execute('DELETE FROM relationship_assertions WHERE namespace = $1', [namespace]);
    await storage.execute('DELETE FROM relationships WHERE namespace = $1', [namespace]);
    await storage.execute('DELETE FROM active_relationship_definitions WHERE namespace = $1', [namespace]);
    await storage.execute('DELETE FROM installed_modules WHERE namespace = $1', [namespace]);
    await storage.execute("DELETE FROM record_versions WHERE namespace = $1 AND logical_type = 'relationship-type-definition'", [namespace]);
    await storage.execute("DELETE FROM logical_records WHERE namespace = $1 AND logical_type = 'relationship-type-definition'", [namespace]);
    await storage.execute('DELETE FROM record_versions WHERE namespace = $1', [namespace]);
    await storage.execute('DELETE FROM logical_records WHERE namespace = $1', [namespace]);
    await storage.execute('INSERT INTO namespaces (name) VALUES ($1) ON CONFLICT DO NOTHING', [namespace]);
    const service = new RecordService(
      storage,
      { generateLogicalId: () => 'unused', generateRecordId: (() => { const recordIds = ['admission-record-v1', 'peer-record-v1']; return () => recordIds.shift() ?? 'fallback-record-v1'; })() } as never,
      { now: () => '2026-08-04T20:00:00.000Z' },
    );
    await service.create({ namespace, logicalId: 'admission-record', logicalType: 'note', content: 'before' });
    await service.create({ namespace, logicalId: 'peer-record', logicalType: 'note', content: 'peer' });
  });

  it('rejects unavailable and never temporal record updates without a successor, canonical history, event, or projection state', async () => {
    const service = new RecordService(
      storage,
      { generateLogicalId: () => 'unused', generateRecordId: () => 'admission-record-v2' } as never,
      { now: () => '2026-08-04T20:01:00.000Z' },
    );

    await expect(service.update('admission-record', {
      content: 'unavailable',
      temporalTransition: { route: 'record-update', kind: 'automatic-carry', carryPolicy: 'always' },
    }, namespace)).rejects.toThrow(TemporalLifecycleUnavailableError);
    await expect(service.update('admission-record', {
      content: 'never',
      temporalTransition: { route: 'record-update', kind: 'automatic-carry', carryPolicy: 'never' },
    }, namespace)).rejects.toThrow(TemporalNeverCarryError);

    expect(await storage.query('SELECT record_id FROM record_versions WHERE namespace = $1 AND logical_id = $2 ORDER BY version', [namespace, 'admission-record'])).toEqual([{ record_id: 'admission-record-v1' }]);
    expect(await storage.query('SELECT segment_id FROM temporal_relationship_segments WHERE namespace = $1', [namespace])).toEqual([]);
    expect(await storage.query('SELECT event_id FROM relationship_lifecycle_events WHERE namespace = $1', [namespace])).toEqual([]);
    expect(await storage.query('SELECT source_sequence FROM projection_watermarks WHERE namespace = $1', [namespace])).toEqual([]);
    expect(await storage.query('SELECT work_id FROM projection_work WHERE namespace = $1', [namespace])).toEqual([]);
  });

  it('executes a record-update transition atomically: successor record, temporal revision, carried relationship successor, lifecycle event, and projection watermark', async () => {
    const definitions = new RelationshipDefinitionService(storage, ids, clock);
    await definitions.install({ namespace, installedBy: 'test', definition: { logicalId: 'policy-carry', predicate: 'dependsOn', category: 'logical', ownerModuleId: 'demo', ownerModuleVersion: '1', storageMode: 'direct', carryPolicy: 'always' } as never });
    const relationship = await new RelationshipMutationCoordinator(storage, ids, clock, new DefaultRelationshipContractValidator(), new RegistryDomainValidationRunner(new InMemoryModuleRegistry())).create({ namespace, fromLogicalId: 'admission-record', toLogicalId: 'peer-record', predicate: 'dependsOn', category: 'logical', actorId: 'test' });
    const incidents = await storage.withTransaction((tx) => new TemporalIncidentSegmentRepository().listForRecordVersionInTransaction(tx, namespace, 'admission-record-v1'));
    expect(incidents).toHaveLength(1);

    const service = new RecordService(
      storage,
      temporalIds('admission-record-v2') as never,
      { now: () => '2027-08-04T20:02:00.000Z' },
    );
    const incident = incidents[0];
    const result = await service.update('admission-record', {
      content: 'after-carry',
      temporalTransition: {
        route: 'record-update',
        kind: 'record-update-transition',
        actor: { kind: 'service', id: 'test' },
        validTime: { kind: 'unknown', reason: 'operator-unknown', provenance: 'integration-test' },
        projectionName: 'temporal-read-model',
        correlationId: 'corr-record-update-carry',
        decisions: [{
          logicalRelationshipId: incident.logicalRelationshipId,
          expectedRelationshipId: incident.relationshipId,
          expectedSegmentId: incident.segmentId,
          expectedEffectivePolicyDigest: incident.effectivePolicyDigest,
          action: 'carry',
        }],
      },
    }, namespace);

    expect(result).toMatchObject({ logicalId: 'admission-record', recordId: 'admission-record-v2', version: 2 });
    expect(await storage.query('SELECT latest_version, current_record_id FROM logical_records WHERE namespace = $1 AND logical_id = $2', [namespace, 'admission-record'])).toEqual([{ latest_version: 2, current_record_id: 'admission-record-v2' }]);
    expect(await storage.query('SELECT record_id, revision_ordinal, valid_time_kind FROM record_version_temporal_revisions WHERE record_id = $1', ['admission-record-v2'])).toEqual([{ record_id: 'admission-record-v2', revision_ordinal: 1, valid_time_kind: 'unknown' }]);

    const versions = await storage.query<{ relationship_id: string; logical_relationship_id: string; predecessor_relationship_id: string | null; from_record_id: string | null }>('SELECT relationship_id, logical_relationship_id, predecessor_relationship_id, from_record_id FROM relationships WHERE namespace = $1 AND logical_relationship_id = $2 ORDER BY created_at, relationship_id', [namespace, incident.logicalRelationshipId]);
    expect(versions).toHaveLength(2);
    const successor = versions.find((row) => row.predecessor_relationship_id === incident.relationshipId);
    expect(successor).toMatchObject({ logical_relationship_id: incident.logicalRelationshipId, predecessor_relationship_id: incident.relationshipId, from_record_id: 'admission-record-v2' });
    expect(await storage.query('SELECT inherited_from_segment_id, canonical_relationship_id FROM temporal_relationship_segments WHERE namespace = $1 AND inherited_from_segment_id = $2', [namespace, incident.segmentId])).toEqual([{ inherited_from_segment_id: incident.segmentId, canonical_relationship_id: successor?.relationship_id }]);
    expect(await storage.query('SELECT tx_to IS NOT NULL AS closed FROM temporal_relationship_revisions WHERE segment_id = $1', [incident.segmentId])).toEqual([{ closed: true }]);
    expect(await storage.query<{ receipt: Record<string, unknown> }>("SELECT receipt FROM relationship_lifecycle_events WHERE namespace = $1 AND receipt ->> 'kind' = 'record-update-transition'", [namespace])).toEqual([expect.objectContaining({ receipt: expect.objectContaining({ successorRecordId: 'admission-record-v2', predecessorRelationshipId: incident.relationshipId }) })]);
    expect(await storage.query('SELECT projection_name, status FROM projection_watermarks WHERE namespace = $1', [namespace])).toEqual([{ projection_name: 'temporal-read-model', status: 'current' }]);
    expect(await storage.query<{ source_sequence: string }>("SELECT source_sequence::text AS source_sequence FROM projection_watermarks WHERE namespace = $1 AND projection_name = 'temporal-read-model'", [namespace])).toEqual([{ source_sequence: '2' }]);
    expect(await storage.query('SELECT work_id FROM projection_work WHERE namespace = $1', [namespace])).toEqual([]);
    expect(relationship.relationship.relationshipId).toBe(incident.relationshipId);
  });

  it('preserves endpoint history and immediate lineage when source then target evolve', async () => {
    const definitions = new RelationshipDefinitionService(storage, ids, clock);
    await definitions.install({ namespace, installedBy: 'test', definition: { logicalId: 'policy-endpoint-history', predicate: 'links', category: 'logical', ownerModuleId: 'demo', ownerModuleVersion: '1', storageMode: 'direct', carryPolicy: 'always' } as never });
    await new RelationshipMutationCoordinator(storage, ids, clock, new DefaultRelationshipContractValidator(), new RegistryDomainValidationRunner(new InMemoryModuleRegistry())).create({ namespace, fromLogicalId: 'admission-record', toLogicalId: 'peer-record', predicate: 'links', category: 'logical', actorId: 'test' });
    const sourceIncident = (await storage.withTransaction((tx) => new TemporalIncidentSegmentRepository().listForRecordVersionInTransaction(tx, namespace, 'admission-record-v1')))[0]!;
    const sourceResult = await new RecordService(storage, temporalIds('admission-record-v2') as never, { now: () => '2027-08-04T20:10:00.000Z' }).update('admission-record', { content: 'source successor', temporalTransition: transition(sourceIncident) }, namespace);
    expect((await new TemporalQueryService(storage).list(namespace, { validAt: '2026-08-04T20:10:00.000Z', recordedAt: '2028-08-04T20:10:00.000Z', includeIndeterminate: true })).indeterminate).toEqual(expect.arrayContaining([expect.objectContaining({ canonicalRelationshipId: expect.any(String), logicalRelationshipId: sourceIncident.logicalRelationshipId, inheritedFromSegmentId: sourceIncident.segmentId })]));
    const targetIncident = (await storage.withTransaction((tx) => new TemporalIncidentSegmentRepository().listForRecordVersionInTransaction(tx, namespace, 'peer-record-v1')))[0]!;
    const targetResult = await new RecordService(storage, temporalIds('peer-record-v2') as never, { now: () => '2027-08-04T20:11:00.000Z' }).update('peer-record', { content: 'target successor', temporalTransition: transition(targetIncident) }, namespace);
    const rows = await storage.query<{ relationship_id: string; predecessor_relationship_id: string | null; from_record_id: string; to_record_id: string }>('SELECT relationship_id, predecessor_relationship_id, from_record_id, to_record_id FROM relationships WHERE namespace = $1 AND logical_relationship_id = $2 ORDER BY created_at, relationship_id', [namespace, sourceIncident.logicalRelationshipId]);
    expect(rows).toEqual([
      expect.objectContaining({ predecessor_relationship_id: null, from_record_id: 'admission-record-v1', to_record_id: 'peer-record-v1' }),
      expect.objectContaining({ from_record_id: sourceResult.recordId, to_record_id: 'peer-record-v1' }),
      expect.objectContaining({ from_record_id: sourceResult.recordId, to_record_id: targetResult.recordId }),
    ]);
    expect(rows[1]?.predecessor_relationship_id).toBe(rows[0]?.relationship_id);
    expect(rows[2]?.predecessor_relationship_id).toBe(rows[1]?.relationship_id);

    const beforeStaleTarget = {
      versions: await storage.query('SELECT record_id FROM record_versions WHERE namespace = $1 AND logical_id = $2 ORDER BY version', [namespace, 'peer-record']),
      relationships: await storage.query('SELECT relationship_id FROM relationships WHERE namespace = $1 AND logical_relationship_id = $2 ORDER BY relationship_id', [namespace, sourceIncident.logicalRelationshipId]),
      segments: await storage.query('SELECT segment_id FROM temporal_relationship_segments WHERE namespace = $1 AND canonical_relationship_id = ANY($2)', [namespace, rows.map((row) => row.relationship_id)]),
      events: await storage.query('SELECT event_id FROM relationship_lifecycle_events WHERE namespace = $1 AND segment_id = ANY($2)', [namespace, (await storage.query<{ segment_id: string }>('SELECT segment_id FROM temporal_relationship_segments WHERE namespace = $1 AND canonical_relationship_id = ANY($2)', [namespace, rows.map((row) => row.relationship_id)])).map((row) => row.segment_id)]),
    };
    await expect(new RecordService(storage, temporalIds('peer-record-v3') as never, { now: () => '2027-08-04T20:12:00.000Z' }).update('peer-record', { content: 'stale target successor', temporalTransition: transition(targetIncident) }, namespace)).rejects.toThrow('no longer matches its captured relationship version, segment, or policy');
    expect({
      versions: await storage.query('SELECT record_id FROM record_versions WHERE namespace = $1 AND logical_id = $2 ORDER BY version', [namespace, 'peer-record']),
      relationships: await storage.query('SELECT relationship_id FROM relationships WHERE namespace = $1 AND logical_relationship_id = $2 ORDER BY relationship_id', [namespace, sourceIncident.logicalRelationshipId]),
      segments: await storage.query('SELECT segment_id FROM temporal_relationship_segments WHERE namespace = $1 AND canonical_relationship_id = ANY($2)', [namespace, rows.map((row) => row.relationship_id)]),
      events: await storage.query('SELECT event_id FROM relationship_lifecycle_events WHERE namespace = $1 AND segment_id = ANY($2)', [namespace, (await storage.query<{ segment_id: string }>('SELECT segment_id FROM temporal_relationship_segments WHERE namespace = $1 AND canonical_relationship_id = ANY($2)', [namespace, rows.map((row) => row.relationship_id)])).map((row) => row.segment_id)]),
    }).toEqual(beforeStaleTarget);
  });

  it('rejects stale transition manifests without mutating successor, temporal revision, relationship history, or projection metadata', async () => {
    const definitions = new RelationshipDefinitionService(storage, ids, clock);
    await definitions.install({ namespace, installedBy: 'test', definition: { logicalId: 'policy-stale', predicate: 'tracks', category: 'logical', ownerModuleId: 'demo', ownerModuleVersion: '1', storageMode: 'direct', carryPolicy: 'always' } as never });
    await new RelationshipMutationCoordinator(storage, ids, clock, new DefaultRelationshipContractValidator(), new RegistryDomainValidationRunner(new InMemoryModuleRegistry())).create({ namespace, fromLogicalId: 'admission-record', toLogicalId: 'peer-record', predicate: 'tracks', category: 'logical', actorId: 'test' });
    const incidents = await storage.withTransaction((tx) => new TemporalIncidentSegmentRepository().listForRecordVersionInTransaction(tx, namespace, 'admission-record-v1'));
    const incident = incidents[0];

    const service = new RecordService(
      storage,
      temporalIds('admission-record-v2') as never,
      { now: () => '2027-08-04T20:03:00.000Z' },
    );
    await expect(service.update('admission-record', {
      content: 'stale-manifest',
      temporalTransition: {
        route: 'record-update',
        kind: 'record-update-transition',
        actor: { kind: 'service', id: 'test' },
        validTime: { kind: 'unknown', reason: 'operator-unknown', provenance: 'integration-test' },
        projectionName: 'temporal-read-model',
        decisions: [{
          logicalRelationshipId: incident.logicalRelationshipId,
          expectedRelationshipId: incident.relationshipId,
          expectedSegmentId: 'seg-stale',
          expectedEffectivePolicyDigest: incident.effectivePolicyDigest,
          action: 'carry',
        }],
      },
    }, namespace)).rejects.toThrow('no longer matches its captured relationship version, segment, or policy');

    expect(await storage.query('SELECT record_id FROM record_versions WHERE namespace = $1 AND logical_id = $2 ORDER BY version', [namespace, 'admission-record'])).toEqual([{ record_id: 'admission-record-v1' }]);
    expect(await storage.query('SELECT record_id FROM record_version_temporal_revisions WHERE record_id = $1', ['admission-record-v2'])).toEqual([]);
    expect(await storage.query('SELECT relationship_id FROM relationships WHERE namespace = $1 AND relationship_type = $2', [namespace, 'tracks'])).toHaveLength(1);
    expect(await storage.query('SELECT projection_name FROM projection_watermarks WHERE namespace = $1', [namespace])).toEqual([]);
    expect(await storage.query('SELECT work_id FROM projection_work WHERE namespace = $1', [namespace])).toEqual([]);
  });

  it.each([
    ['disabled', '1', 'module-not-active'],
    ['active', '2', 'module-version-mismatch'],
  ] as const)('fails closed for a persisted %s policy owner while preserving captured history', async (status, moduleVersion, reason) => {
    const definitions = new RelationshipDefinitionService(storage, ids, clock);
    await definitions.install({ namespace, installedBy: 'test', definition: { logicalId: 'policy-owner-compatibility', predicate: 'ownerCompat', category: 'logical', ownerModuleId: 'demo', ownerModuleVersion: '1', storageMode: 'direct', carryPolicy: 'always' } as never });
    await new RelationshipMutationCoordinator(storage, ids, clock, new DefaultRelationshipContractValidator(), new RegistryDomainValidationRunner(new InMemoryModuleRegistry())).create({ namespace, fromLogicalId: 'admission-record', toLogicalId: 'peer-record', predicate: 'ownerCompat', category: 'logical', actorId: 'test' });
    const incident = (await storage.withTransaction((tx) => new TemporalIncidentSegmentRepository().listForRecordVersionInTransaction(tx, namespace, 'admission-record-v1')))[0]!;
    await storage.execute(`INSERT INTO installed_modules (namespace,module_id,installation_logical_id,module_version,source_kind,source_location,canonical_source_location,entrypoint,api_version,status,installed_at,installed_by,updated_at) VALUES ($1,'demo','module-installation-demo',$2,'local-path','/demo','/demo','index.js',1,$3,NOW(),'test',NOW())`, [namespace, moduleVersion, status]);

    await expect(new RecordService(storage, temporalIds('admission-record-v2') as never, { now: () => '2027-08-04T20:03:00.000Z' }).update('admission-record', { content: 'owner-unavailable', temporalTransition: transition(incident) }, namespace)).rejects.toMatchObject({
      name: ModuleUnavailableError.name,
      details: { namespace, moduleId: 'demo', definitionLogicalId: incident.definitionLogicalId, definitionRecordId: incident.definitionRecordId, expectedModuleVersion: '1', actualModuleVersion: moduleVersion, reason },
    });

    expect(await storage.query('SELECT record_id FROM record_versions WHERE namespace = $1 AND logical_id = $2 ORDER BY version', [namespace, 'admission-record'])).toEqual([{ record_id: 'admission-record-v1' }]);
    expect(await storage.query('SELECT record_id FROM record_version_temporal_revisions WHERE record_id = $1', ['admission-record-v2'])).toEqual([]);
    expect(await storage.query('SELECT segment_id FROM temporal_relationship_segments WHERE namespace = $1 AND inherited_from_segment_id = $2', [namespace, incident.segmentId])).toEqual([]);
    expect(await storage.query('SELECT event_id FROM relationship_lifecycle_events WHERE namespace = $1', [namespace])).toHaveLength(1);
    expect(await storage.query('SELECT projection_name FROM projection_watermarks WHERE namespace = $1', [namespace])).toEqual([]);
    const historical = await new TemporalQueryService(storage).list(namespace, { validAt: '2026-08-04T20:00:00.000Z', recordedAt: '2028-08-04T20:00:00.000Z', includeIndeterminate: true });
    expect(historical.indeterminate).toEqual(expect.arrayContaining([expect.objectContaining({ segmentId: incident.segmentId, policyDigest: incident.policyDigest, effectivePolicyDigest: incident.effectivePolicyDigest, ownerAvailability: { state: status === 'active' ? 'version-mismatch' : 'unavailable', moduleId: 'demo', expectedModuleVersion: '1', actualModuleVersion: moduleVersion } })]));
  });

  it('queues recompute work and projection watermark without creating a carried relationship successor', async () => {
    const definitions = new RelationshipDefinitionService(storage, ids, clock);
    await definitions.install({ namespace, installedBy: 'test', definition: { logicalId: 'policy-recompute', predicate: 'rechecks', category: 'logical', ownerModuleId: 'demo', ownerModuleVersion: '1', storageMode: 'direct', carryPolicy: 'recompute' } as never });
    await new RelationshipMutationCoordinator(storage, ids, clock, new DefaultRelationshipContractValidator(), new RegistryDomainValidationRunner(new InMemoryModuleRegistry())).create({ namespace, fromLogicalId: 'admission-record', toLogicalId: 'peer-record', predicate: 'rechecks', category: 'logical', actorId: 'test' });
    const incidents = await storage.withTransaction((tx) => new TemporalIncidentSegmentRepository().listForRecordVersionInTransaction(tx, namespace, 'admission-record-v1'));
    const incident = incidents[0];

    const service = new RecordService(
      storage,
      temporalIds('admission-record-v2') as never,
      { now: () => '2027-08-04T20:04:00.000Z' },
    );
    await service.update('admission-record', {
      content: 'queue-recompute',
      temporalTransition: {
        route: 'record-update',
        kind: 'record-update-transition',
        actor: { kind: 'service', id: 'test' },
        validTime: { kind: 'unknown', reason: 'operator-unknown', provenance: 'integration-test' },
        projectionName: 'temporal-read-model',
        decisions: [{
          logicalRelationshipId: incident.logicalRelationshipId,
          expectedRelationshipId: incident.relationshipId,
          expectedSegmentId: incident.segmentId,
          expectedEffectivePolicyDigest: incident.effectivePolicyDigest,
          action: 'queue-recompute',
        }],
      },
    }, namespace);

    expect(await storage.query('SELECT record_id, revision_ordinal FROM record_version_temporal_revisions WHERE record_id = $1', ['admission-record-v2'])).toEqual([{ record_id: 'admission-record-v2', revision_ordinal: 1 }]);
    expect(await storage.query('SELECT relationship_id FROM relationships WHERE namespace = $1 AND relationship_type = $2', [namespace, 'rechecks'])).toHaveLength(1);
    expect(await storage.query('SELECT segment_id FROM temporal_relationship_segments WHERE namespace = $1 AND inherited_from_segment_id = $2', [namespace, incident.segmentId])).toEqual([]);
    expect(await storage.query('SELECT work_kind, status, segment_id FROM projection_work WHERE namespace = $1', [namespace])).toEqual([{ work_kind: 'recompute', status: 'pending', segment_id: incident.segmentId }]);
    expect(await storage.query('SELECT projection_name, status FROM projection_watermarks WHERE namespace = $1', [namespace])).toEqual([{ projection_name: 'temporal-read-model', status: 'current' }]);
  });

  it('keeps an authored asserted never-policy segment exact while the endpoint record advances', async () => {
    const definitions = new RelationshipDefinitionService(storage, ids, clock);
    await definitions.install({ namespace, installedBy: 'test', definition: { logicalId: 'policy-asserted-never', predicate: 'supports', category: 'evidentiary', ownerModuleId: 'evidence-module', ownerModuleVersion: '1', storageMode: 'asserted', carryPolicy: 'never' } as never });
    await storage.execute(`INSERT INTO installed_modules (namespace,module_id,installation_logical_id,module_version,source_kind,source_location,canonical_source_location,entrypoint,api_version,status,installed_at,installed_by,updated_at) VALUES ($1,'evidence-module','evidence-install','1','local-path','/evidence','/evidence','index.js',1,'active',NOW(),'test',NOW())`, [namespace]);
    const repository = new PostgresRelationshipAssertionRepository(storage);
    const assertions = new RelationshipAssertionService(repository, ids, clock, new PostgresAssertionValidationContext(storage, new PostgresRelationshipDefinitionResolver(storage), repository));
    const asserted = await assertions.create({ namespace, predicate: 'supports', category: 'evidentiary', source: { namespace, logicalId: 'admission-record', recordId: 'admission-record-v1', version: 1 }, target: { namespace, logicalId: 'peer-record', recordId: 'peer-record-v1', version: 1 }, evidenceRefs: [{ namespace, logicalId: 'admission-record', recordId: 'admission-record-v1', version: 1 }], definition: { kind: 'namespace-exact', namespace, definitionLogicalId: 'policy-asserted-never', definitionVersion: 1, moduleId: 'evidence-module', moduleVersion: '1' }, actor: { kind: 'service', id: 'test' } });
    const incident = (await storage.withTransaction((tx) => new TemporalIncidentSegmentRepository().listForRecordVersionInTransaction(tx, namespace, 'admission-record-v1')))[0]!;
    expect(incident).toMatchObject({ representation: 'asserted', relationshipId: asserted.assertion.assertionId, effectivePolicy: 'never' });
    const result = await new RecordService(storage, temporalIds('admission-record-v2') as never, { now: () => '2027-08-04T20:05:00.000Z' }).update('admission-record', { content: 'asserted-never-successor', temporalTransition: { route: 'record-update', kind: 'record-update-transition', actor: { kind: 'service', id: 'test' }, validTime: { kind: 'unknown', reason: 'operator-unknown', provenance: 'integration-test' }, projectionName: 'temporal-read-model', decisions: [{ logicalRelationshipId: incident.logicalRelationshipId, expectedRelationshipId: incident.relationshipId, expectedSegmentId: incident.segmentId, expectedEffectivePolicyDigest: incident.effectivePolicyDigest, action: 'do-not-carry', reason: 'exact asserted evidence' }] } }, namespace);
    expect(result.recordId).toBe('admission-record-v2');
    await expect(repository.get(asserted.assertion.assertionId)).resolves.toMatchObject({ source: { recordId: 'admission-record-v1' }, target: { recordId: 'peer-record-v1' } });
    expect(await storage.query('SELECT segment_id FROM temporal_relationship_segments WHERE namespace = $1 AND inherited_from_segment_id = $2', [namespace, incident.segmentId])).toEqual([]);
    expect(await storage.query("SELECT event_id FROM relationship_lifecycle_events WHERE namespace = $1 AND receipt ->> 'kind' = 'record-update-transition'", [namespace])).toEqual([]);
  });

  it('honors never by requiring do-not-carry and creating no inherited relationship successor', async () => {
    const definitions = new RelationshipDefinitionService(storage, ids, clock);
    await definitions.install({ namespace, installedBy: 'test', definition: { logicalId: 'policy-never', predicate: 'neverLink', category: 'logical', ownerModuleId: 'demo', ownerModuleVersion: '1', storageMode: 'direct', carryPolicy: 'never' } as never });
    await new RelationshipMutationCoordinator(storage, ids, clock, new DefaultRelationshipContractValidator(), new RegistryDomainValidationRunner(new InMemoryModuleRegistry())).create({ namespace, fromLogicalId: 'admission-record', toLogicalId: 'peer-record', predicate: 'neverLink', category: 'logical', actorId: 'test' });
    const incidents = await storage.withTransaction((tx) => new TemporalIncidentSegmentRepository().listForRecordVersionInTransaction(tx, namespace, 'admission-record-v1'));
    const incident = incidents[0];

    const service = new RecordService(
      storage,
      temporalIds('admission-record-v2') as never,
      { now: () => '2027-08-04T20:05:00.000Z' },
    );
    await service.update('admission-record', {
      content: 'never-do-not-carry',
      temporalTransition: {
        route: 'record-update',
        kind: 'record-update-transition',
        actor: { kind: 'service', id: 'test' },
        validTime: { kind: 'unknown', reason: 'operator-unknown', provenance: 'integration-test' },
        projectionName: 'temporal-read-model',
        decisions: [{
          logicalRelationshipId: incident.logicalRelationshipId,
          expectedRelationshipId: incident.relationshipId,
          expectedSegmentId: incident.segmentId,
          expectedEffectivePolicyDigest: incident.effectivePolicyDigest,
          action: 'do-not-carry',
          reason: 'policy-never',
        }],
      },
    }, namespace);

    expect(await storage.query('SELECT record_id, revision_ordinal FROM record_version_temporal_revisions WHERE record_id = $1', ['admission-record-v2'])).toEqual([{ record_id: 'admission-record-v2', revision_ordinal: 1 }]);
    expect(await storage.query('SELECT relationship_id, predecessor_relationship_id, from_record_id FROM relationships WHERE namespace = $1 AND relationship_type = $2 ORDER BY created_at, relationship_id', [namespace, 'neverLink'])).toEqual([expect.objectContaining({ predecessor_relationship_id: null, from_record_id: 'admission-record-v1' })]);
    expect(await storage.query('SELECT segment_id FROM temporal_relationship_segments WHERE namespace = $1 AND inherited_from_segment_id = $2', [namespace, incident.segmentId])).toEqual([]);
    expect(await storage.query("SELECT event_id FROM relationship_lifecycle_events WHERE namespace = $1 AND receipt ->> 'kind' = 'record-update-transition'", [namespace])).toEqual([]);
    expect(await storage.query('SELECT work_id FROM projection_work WHERE namespace = $1', [namespace])).toEqual([]);
    expect(await storage.query('SELECT projection_name, status FROM projection_watermarks WHERE namespace = $1', [namespace])).toEqual([{ projection_name: 'temporal-read-model', status: 'current' }]);
  });

  it('rolls back the entire record-update transition when projection work acknowledgement fails', async () => {
    const definitions = new RelationshipDefinitionService(storage, ids, clock);
    await definitions.install({ namespace, installedBy: 'test', definition: { logicalId: 'policy-rollback', predicate: 'rollbackLink', category: 'logical', ownerModuleId: 'demo', ownerModuleVersion: '1', storageMode: 'direct', carryPolicy: 'recompute' } as never });
    await new RelationshipMutationCoordinator(storage, ids, clock, new DefaultRelationshipContractValidator(), new RegistryDomainValidationRunner(new InMemoryModuleRegistry())).create({ namespace, fromLogicalId: 'admission-record', toLogicalId: 'peer-record', predicate: 'rollbackLink', category: 'logical', actorId: 'test' });
    const incidents = await storage.withTransaction((tx) => new TemporalIncidentSegmentRepository().listForRecordVersionInTransaction(tx, namespace, 'admission-record-v1'));
    const incident = incidents[0];
    const duplicateIdempotencyKey = `recompute:admission-record-v2:${incident.logicalRelationshipId}:${incident.segmentId}`;
    await storage.execute('INSERT INTO projection_work (work_id, namespace, segment_id, policy_digest, source_sequence, work_kind, status, idempotency_key, created_at, completed_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', ['pwork_existing', namespace, incident.segmentId, incident.policyDigest, 1, 'recompute', 'pending', duplicateIdempotencyKey, '2026-08-04T20:06:00.000Z', null]);

    const service = new RecordService(
      storage,
      temporalIds('admission-record-v2') as never,
      { now: () => '2027-08-04T20:06:30.000Z' },
    );
    await expect(service.update('admission-record', {
      content: 'rollback-on-projection-work-failure',
      temporalTransition: {
        route: 'record-update',
        kind: 'record-update-transition',
        actor: { kind: 'service', id: 'test' },
        validTime: { kind: 'unknown', reason: 'operator-unknown', provenance: 'integration-test' },
        projectionName: 'temporal-read-model',
        decisions: [{
          logicalRelationshipId: incident.logicalRelationshipId,
          expectedRelationshipId: incident.relationshipId,
          expectedSegmentId: incident.segmentId,
          expectedEffectivePolicyDigest: incident.effectivePolicyDigest,
          action: 'queue-recompute',
        }],
      },
    }, namespace)).rejects.toThrow(/uq_projection_work_idempotency|duplicate key/);

    expect(await storage.query('SELECT record_id FROM record_versions WHERE namespace = $1 AND logical_id = $2 ORDER BY version', [namespace, 'admission-record'])).toEqual([{ record_id: 'admission-record-v1' }]);
    expect(await storage.query('SELECT record_id FROM record_version_temporal_revisions WHERE record_id = $1', ['admission-record-v2'])).toEqual([]);
    expect(await storage.query('SELECT relationship_id FROM relationships WHERE namespace = $1 AND relationship_type = $2', [namespace, 'rollbackLink'])).toHaveLength(1);
    expect(await storage.query('SELECT segment_id FROM temporal_relationship_segments WHERE namespace = $1 AND inherited_from_segment_id = $2', [namespace, incident.segmentId])).toEqual([]);
    expect(await storage.query('SELECT work_id, idempotency_key FROM projection_work WHERE namespace = $1 AND idempotency_key = $2', [namespace, duplicateIdempotencyKey])).toEqual([{ work_id: 'pwork_existing', idempotency_key: duplicateIdempotencyKey }]);
    expect(await storage.query('SELECT projection_name FROM projection_watermarks WHERE namespace = $1', [namespace])).toEqual([]);
  });
});