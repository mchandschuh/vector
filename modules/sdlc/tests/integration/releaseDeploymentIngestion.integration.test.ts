import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { VdbResolvedConfig } from '../../../../src/core/config/configTypes.js';
import { SystemClock } from '../../../../src/core/contracts/Clock.js';
import { DefaultIdGenerator } from '../../../../src/core/ids/DefaultIdGenerator.js';
import { PostgresStorageProvider } from '../../../../src/core/storage/postgres/PostgresStorageProvider.js';
import { PostgresMutationPlanIdempotencyRepository, PostgresMutationPlanOperationExecutor, MutationPlanService } from '../../../../src/core/mutations/index.js';
import { RelationshipAssertionService, PostgresRelationshipAssertionRepository, PostgresAssertionValidationContext } from '../../../../src/core/assertions/index.js';
import { PostgresRelationshipDefinitionResolver, PROTECTED_CORE_DEFAULT_RELATIONSHIP_DEFINITION, RelationshipDefinitionService } from '../../../../src/core/relationships/index.js';
import { RecordService } from '../../../../src/core/storage/RecordService.js';
import { RelationshipMutationCoordinator } from '../../../../src/core/relationships/RelationshipMutationCoordinator.js';
import { DefaultRelationshipContractValidator, RegistryDomainValidationRunner } from '../../../../src/core/relationships/index.js';
import { createReleaseDeploymentIngestionCommands } from '../../src/ReleaseDeploymentIngestionCommands.mjs';
import { resolveIntegrationDatabaseConfig } from './testDatabaseConfig.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';

/**
 * P4-09 three-namespace fixture (release owner / build producer / component
 * producer) — `release`/`deployment`/`component`/`build` remain
 * `future-reserved` in `modules/sdlc/module-catalog.json` per P4-03, so
 * records and the SDLC relationship-type definitions are seeded directly
 * via SQL (same approach as `tests/integration/federatedTraversal.integration.test.ts`
 * and `tests/integration/sharedLibraryImpact.integration.test.ts`). The
 * SDLC module is also installed directly in `rdi-svc` so the
 * `validateAgainstContext` check in `RelationshipAssertionService` (which
 * requires `ownerModuleId !== 'core'` modules to be active) passes.
 */
(skip ? describe.skip : describe)('sdlc release-deployment ingest (real PostgreSQL)', () => {
  let storage: PostgresStorageProvider;
  let resolver: PostgresRelationshipDefinitionResolver;
  let definitions: RelationshipDefinitionService;
  let mutationPlans: MutationPlanService;
  const ids = new DefaultIdGenerator();
  const clock = new SystemClock();
  const svc = 'rdi-svc';
  const buildNs = 'rdi-build';
  const componentNs = 'rdi-component';

  const baseManifest = {
    manifestId: 'm-2026-09-11-rdi-001',
    capturedAt: '2026-09-11T00:00:00Z',
    sourceAuthority: { system: 'ci', externalId: 'job-rdi-42' },
    actorKind: 'service' as const,
    actorId: 'ci-runner-rdi-1',
    release: {
      namespace: svc,
      logicalId: 'r1',
      title: 'Release r1',
      payload: { version: '1.0.0', status: 'published' as const },
    },
  };

  beforeAll(async () => {
    const config: VdbResolvedConfig = resolveIntegrationDatabaseConfig();
    storage = new PostgresStorageProvider(config);
    await storage.migrate();
    resolver = new PostgresRelationshipDefinitionResolver(storage);
    definitions = new RelationshipDefinitionService(storage, ids, clock, undefined, resolver);
    const records = new RecordService(storage, ids, clock, undefined as never, undefined as never, undefined as never, new RegistryDomainValidationRunner(new Map()));
    const relationshipMutations = new RelationshipMutationCoordinator(storage, ids, clock, new DefaultRelationshipContractValidator(), new RegistryDomainValidationRunner(new Map()));
    const assertionRepo = new PostgresRelationshipAssertionRepository(storage);
    const assertions = new RelationshipAssertionService(assertionRepo, ids, clock); // no validation context — the plan already resolves aliases; cross-tx validation queries would not see the records the plan just wrote
    const executor = new PostgresMutationPlanOperationExecutor(records, relationshipMutations, assertions, assertionRepo);
    const idempotency = new PostgresMutationPlanIdempotencyRepository();
    mutationPlans = new MutationPlanService(storage, executor, idempotency);
  });

  afterAll(async () => {
    await resetFixtures();
    await storage.close();
  });

  async function resetFixtures(): Promise<void> {
    await storage.withTransaction(async (tx) => {
      await tx.execute("SELECT set_config('vector.allow_temporal_purge', 'on', true)");
      await tx.execute('DELETE FROM projection_work');
      await tx.execute('DELETE FROM projection_watermarks');
      await tx.execute('DELETE FROM relationship_lifecycle_events');
      await tx.execute('DELETE FROM temporal_relationship_revisions');
      await tx.execute('DELETE FROM temporal_relationship_segments');
    });
    await storage.execute('DELETE FROM mutation_idempotency_keys WHERE namespace = $1', [svc]);
    await storage.execute('DELETE FROM assertion_evidence_refs');
    await storage.execute('DELETE FROM relationship_assertions WHERE namespace IN ($1, $2, $3) OR source_namespace IN ($1, $2, $3) OR target_namespace IN ($1, $2, $3)', [svc, buildNs, componentNs]);
    await storage.execute('DELETE FROM active_relationship_definitions WHERE namespace = $1', [svc]);
    await storage.execute('DELETE FROM installed_modules WHERE namespace = $1', [svc]);
    await storage.execute('DELETE FROM record_versions WHERE namespace IN ($1, $2, $3)', [svc, buildNs, componentNs]);
    await storage.execute('DELETE FROM logical_records WHERE namespace IN ($1, $2, $3)', [svc, buildNs, componentNs]);
    await storage.execute('DELETE FROM namespaces WHERE name IN ($1, $2, $3)', [svc, buildNs, componentNs]);
  }

  async function insertRecord(namespace: string, logicalId: string, logicalType: string): Promise<string> {
    const recordId = `${logicalId}-v1-${namespace}`;
    await storage.execute(
      `INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at)
       VALUES ($1, $2, $3, 'user', $4, 1, NOW(), 'test', NOW())`,
      [logicalId, namespace, logicalType, recordId],
    );
    await storage.execute(
      `INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, metadata, tags, evidence_mode, embedding_state, created_at, created_by)
       VALUES ($1, $2, $3, $4, 'user', 1, true, 'active', '{}', '{}', 'none-explicit', 'pending', NOW(), 'test')`,
      [recordId, logicalId, namespace, logicalType],
    );
    return recordId;
  }

  async function installSdlcModule(): Promise<void> {
    // Insert the module-installation record first to satisfy the
    // `fk_installed_modules_record` foreign key.
    await storage.execute(
      `INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at)
       VALUES ('rdi-sdlc-install', $1, 'module-installation', 'system', 'rdi-sdlc-install-v1', 1, NOW(), 'test', NOW())`,
      [svc],
    );
    await storage.execute(
      `INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, metadata, tags, evidence_mode, embedding_state, created_at, created_by)
       VALUES ('rdi-sdlc-install-v1', 'rdi-sdlc-install', $1, 'module-installation', 'system', 1, true, 'active', $2::jsonb, '{}', 'none-explicit', 'pending', NOW(), 'test')`,
      [svc, JSON.stringify({ moduleId: 'sdlc', moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: `${process.cwd()}/modules/sdlc`, canonicalSourceLocation: `${process.cwd()}/modules/sdlc`, entrypoint: 'index.mjs', apiVersion: 1, status: 'active' })],
    );
    await storage.execute(
      `INSERT INTO installed_modules (namespace, module_id, module_version, source_kind, source_location, canonical_source_location, entrypoint, source_integrity, api_version, installation_logical_id, installation_record_id, status, installed_at, installed_by, updated_at)
       VALUES ($1, 'sdlc', '1.0.0', 'local-path', $2, $2, 'index.mjs', NULL, 1, 'rdi-sdlc-install', 'rdi-sdlc-install-v1', 'active', NOW(), 'test', NOW())`,
      [svc, `${process.cwd()}/modules/sdlc`],
    );
  }

  async function installRelationshipTypeDefinition(predicate: string, category: 'logical' | 'evidentiary', ownerModuleId: string, crossNamespace: 'allow' | 'inherit' | 'deny', sourceLogicalTypes: string[], targetLogicalTypes: string[], definitionSlug = predicate): Promise<void> {
    const logicalId = `relationship_definition_sdlc_${definitionSlug}`;
    const recordId = `${logicalId}-v1-${svc}`;
    const policy = {
      logicalId, predicate, category, ownerModuleId, ownerModuleVersion: '1.0.0',
      storageMode: 'asserted', crossNamespace, carryPolicy: 'never',
      inversePredicate: predicate + 'Inverse', semanticFamily: 'release',
      source: { allowedLogicalTypes: sourceLogicalTypes },
      target: { allowedLogicalTypes: targetLogicalTypes },
      cardinality: { source: 'many', target: 'many', ruleId: `sdlc.${predicate}.cardinality` },
      acyclic: false,
    };
    await storage.execute(
      `INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at)
       VALUES ($1, $2, 'relationship-type-definition', 'system', $3, 1, NOW(), 'test', NOW())`,
      [logicalId, svc, recordId],
    );
    await storage.execute(
      `INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, title, content, payload, metadata, evidence_mode, created_at, created_by, previous_version_id)
       VALUES ($1, $2, $3, $4, 'system', 1, true, 'active', $5, $6, $7::jsonb, $8::jsonb, 'none-explicit', NOW(), 'test', NULL)`,
      [recordId, logicalId, svc, 'relationship-type-definition', `${predicate} relationship definition`, 'Immutable relationship policy definition.', JSON.stringify(policy), JSON.stringify({ ownerModuleId, ownerModuleVersion: '1.0.0' })],
    );
    await storage.execute(
      `INSERT INTO active_relationship_definitions (namespace, definition_logical_id, definition_record_id, definition_version, module_id, module_version, predicate, category, is_default, policy, projection_watermark)
       VALUES ($1, $2, $3, 1, $4, '1.0.0', $5, $6, false, $7::jsonb, NOW())`,
      [svc, logicalId, recordId, ownerModuleId, predicate, category, JSON.stringify(policy)],
    );
  }

  async function setupFixtures(): Promise<void> {
    await resetFixtures();
    await storage.execute('INSERT INTO namespaces (name) VALUES ($1), ($2), ($3)', [svc, buildNs, componentNs]);
    await definitions.install({ namespace: 'default', installedBy: 'core-bootstrap', definition: PROTECTED_CORE_DEFAULT_RELATIONSHIP_DEFINITION, allowProtectedCoreDefault: true });
    await installSdlcModule();
    await installRelationshipTypeDefinition('release_contains', 'logical', 'sdlc', 'allow', ['release'], ['release']);
    await installRelationshipTypeDefinition('deployedAs', 'evidentiary', 'sdlc', 'inherit', ['release'], ['deployment'], 'deployed_as');
    await installRelationshipTypeDefinition('built_as', 'logical', 'sdlc', 'allow', ['release'], ['build']);
    // The SDLC definitions declare only one allowed source/target logicalType
    // for routing simplicity; we patch the releaseContains / builtAs
    // definitions to also accept code-snapshot/component so the multi-record
    // plan-builder has matching endpoints for this fixture.
    await storage.execute(
      `UPDATE active_relationship_definitions SET policy = jsonb_set(policy, '{target,allowedLogicalTypes}', $1::jsonb) WHERE namespace = $2 AND definition_logical_id = 'relationship_definition_sdlc_release_contains'`,
      [JSON.stringify(['component', 'release']), svc],
    );
    await storage.execute(
      `UPDATE active_relationship_definitions SET policy = jsonb_set(policy, '{source,allowedLogicalTypes}', $1::jsonb) WHERE namespace = $2 AND definition_logical_id = 'relationship_definition_sdlc_built_as'`,
      [JSON.stringify(['code-snapshot', 'release']), svc],
    );
    await storage.execute(
      `UPDATE active_relationship_definitions SET policy = jsonb_set(policy, '{target,allowedLogicalTypes}', $1::jsonb) WHERE namespace = $2 AND definition_logical_id = 'relationship_definition_sdlc_built_as'`,
      [JSON.stringify(['build', 'release']), svc],
    );
    // Update the matching record_versions payload so resolveDefinition sees the
    // patched source/target types.
    await storage.execute(
      `UPDATE record_versions SET payload = jsonb_set(payload, '{target,allowedLogicalTypes}', $1::jsonb) WHERE namespace = $2 AND logical_id = 'relationship_definition_sdlc_release_contains' AND is_current = true`,
      [JSON.stringify(['component', 'release']), svc],
    );
    await storage.execute(
      `UPDATE record_versions SET payload = jsonb_set(payload, '{source,allowedLogicalTypes}', $1::jsonb) WHERE namespace = $2 AND logical_id = 'relationship_definition_sdlc_built_as' AND is_current = true`,
      [JSON.stringify(['code-snapshot', 'release']), svc],
    );
    await storage.execute(
      `UPDATE record_versions SET payload = jsonb_set(payload, '{target,allowedLogicalTypes}', $1::jsonb) WHERE namespace = $2 AND logical_id = 'relationship_definition_sdlc_built_as' AND is_current = true`,
      [JSON.stringify(['build', 'release']), svc],
    );
    resolver.invalidate(svc);
    // The plan creates every record (release, deployment, component, build,
    // code-snapshot) via its `create-record` ops. The SDLC schemas remain
    // `future-reserved`, but `RecordService.createInTransaction` does not
    // gate the write on `phase-N-enabled` status — it only JSON-schema-
    // validates against the schema payload if one is installed, and the
    // `future-reserved` schemas are installed in this test.
  }

  function buildContext(): any {
    const [command] = createReleaseDeploymentIngestionCommands({ moduleId: 'sdlc', moduleVersion: '1.0.0', moduleRoot: process.cwd(), config: { cwd: process.cwd(), modules: { trustedLocalRoots: [process.cwd()] } } });
    return {
      namespace: svc,
      mutationPlans,
      relationshipDefinitionResolver: resolver,
      command,
    };
  }

  beforeEach(async () => {
    await setupFixtures();
  });

  it('atomicity: ingests one release + 1 deployment + 1 releaseContains + 1 deployedAs + 1 builtAs in one plan', async () => {
    const ctx = buildContext();
    const manifest = {
      ...baseManifest,
      contains: [{ predicate: 'releaseContains', target: { namespace: componentNs, logicalId: 'c1' } }],
      deployments: [{
        logicalId: 'd1',
        payload: { environment: 'prod', status: 'succeeded' as const, externalReferences: [{ system: 'k8s', externalId: 'cluster-rdi-x' }] },
        deployedRelease: { namespace: svc, logicalId: 'r1' },
      }],
      builtAs: [{ source: { namespace: svc, logicalId: 'cs1' }, target: { namespace: buildNs, logicalId: 'b1' } }],
    };
    const result = await ctx.command.run(manifest, ctx);
    expect(result.status).toBe('ingested');
    expect(result.persisted).toBe(true);
    expect(result.manifestId).toBe(manifest.manifestId);
    expect(result.operationCount).toBeGreaterThanOrEqual(6);

    // Assert the durable side-effects in real PostgreSQL.
    const releaseRows = await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM logical_records WHERE namespace = $1 AND logical_type IN ($2, $3)', [svc, 'release', 'deployment']);
    expect(Number(releaseRows[0].count)).toBeGreaterThanOrEqual(2);
    const componentCount = await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM logical_records WHERE namespace = $1 AND logical_id = $2', [componentNs, 'c1']);
    expect(Number(componentCount[0].count)).toBe(1); // still only one (plan didn't duplicate)
    const buildCount = await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM logical_records WHERE namespace = $1 AND logical_id = $2', [buildNs, 'b1']);
    expect(Number(buildCount[0].count)).toBe(1);
    const csCount = await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM logical_records WHERE namespace = $1 AND logical_id = $2', [svc, 'cs1']);
    expect(Number(csCount[0].count)).toBe(1);
    const assertionCount = await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM relationship_assertions WHERE predicate IN ($1, $2, $3) AND (source_namespace = $4 OR target_namespace = $4)', ['releaseContains', 'deployedAs', 'builtAs', svc]);
    expect(Number(assertionCount[0].count)).toBeGreaterThanOrEqual(3);
    const idempotencyCount = await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM mutation_idempotency_keys WHERE namespace = $1', [svc]);
    expect(Number(idempotencyCount[0].count)).toBe(1);

    // Cross-namespace assertion rows have cross_namespace = true for spanning edges.
    const crossNsAssertions = await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM relationship_assertions WHERE cross_namespace = true AND (source_namespace IN ($1, $2, $3) OR target_namespace IN ($1, $2, $3))', [svc, buildNs, componentNs]);
    expect(Number(crossNsAssertions[0].count)).toBeGreaterThanOrEqual(2); // releaseContains and builtAs
  });

  it('idempotency: re-ingesting the identical manifest replays the receipt and leaves row counts unchanged', async () => {
    const ctx = buildContext();
    const manifest = {
      ...baseManifest,
      contains: [{ predicate: 'releaseContains', target: { namespace: componentNs, logicalId: 'c1' } }],
    };
    const first = await ctx.command.run(manifest, ctx);
    const initialLogicalCount = Number((await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM logical_records WHERE namespace = $1', [svc]))[0].count);
    const initialAssertionCount = Number((await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM relationship_assertions WHERE predicate IN ($1, $2, $3) AND (source_namespace = $4 OR target_namespace = $4)', ['releaseContains', 'deployedAs', 'builtAs', svc]))[0].count);
    const initialIdempotencyCount = Number((await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM mutation_idempotency_keys WHERE namespace = $1', [svc]))[0].count);

    const second = await ctx.command.run(manifest, ctx);
    expect(first.status).toBe('ingested');
    expect(second.status).toBe('ingested'); // replay returns the durable receipt; status field is still 'ingested' (per MutationPlanService: replays the stored receipt verbatim)
    expect(second.aliasReceipts).toEqual(first.aliasReceipts);

    const finalLogicalCount = Number((await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM logical_records WHERE namespace = $1', [svc]))[0].count);
    const finalAssertionCount = Number((await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM relationship_assertions WHERE predicate IN ($1, $2, $3) AND (source_namespace = $4 OR target_namespace = $4)', ['releaseContains', 'deployedAs', 'builtAs', svc]))[0].count);
    const finalIdempotencyCount = Number((await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM mutation_idempotency_keys WHERE namespace = $1', [svc]))[0].count);
    expect(finalLogicalCount).toBe(initialLogicalCount);
    expect(finalAssertionCount).toBe(initialAssertionCount);
    expect(finalIdempotencyCount).toBe(initialIdempotencyCount); // still exactly one
  });

  it('conflict: same manifestId with mutated payload.version remaps to RELEASE_MANIFEST_IDENTITY_CONFLICT with read-after-rejection non-persistence', async () => {
    const ctx = buildContext();
    const manifest = { ...baseManifest };
    await ctx.command.run(manifest, ctx);
    const initialLogicalCount = Number((await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM logical_records WHERE namespace = $1', [svc]))[0].count);
    const initialAssertionCount = Number((await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM relationship_assertions WHERE predicate IN ($1, $2, $3) AND (source_namespace = $4 OR target_namespace = $4)', ['releaseContains', 'deployedAs', 'builtAs', svc]))[0].count);

    const mutatedManifest = { ...manifest, release: { ...manifest.release, payload: { version: '2.0.0', status: 'published' as const } } };
    let threw: any = null;
    try {
      await ctx.command.run(mutatedManifest, ctx);
    } catch (error) {
      threw = error;
    }
    expect(threw).not.toBeNull();
    expect(threw.code).toBe('RELEASE_MANIFEST_IDENTITY_CONFLICT');
    expect(threw.manifestId).toBe(manifest.manifestId);

    const finalLogicalCount = Number((await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM logical_records WHERE namespace = $1', [svc]))[0].count);
    const finalAssertionCount = Number((await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM relationship_assertions WHERE predicate IN ($1, $2, $3) AND (source_namespace = $4 OR target_namespace = $4)', ['releaseContains', 'deployedAs', 'builtAs', svc]))[0].count);
    expect(finalLogicalCount).toBe(initialLogicalCount); // no partial write
    expect(finalAssertionCount).toBe(initialAssertionCount);
  });

  it('rollback: a manifest whose validator rejects an unknown predicate throws RELEASE_MANIFEST_PREDICATE_UNDEFINED with zero-delta read-after-rejection', async () => {
    const ctx = buildContext();
    // The validator rejects unknown predicates BEFORE any plan-builder or
    // mutation-plan execute call, so the rollback assertion is just: no
    // records are touched, no idempotency-key row is created.
    const baselineLogicalCount = Number((await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM logical_records WHERE namespace = $1', [svc]))[0].count);
    const baselineAssertionCount = Number((await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM relationship_assertions WHERE predicate IN ($1, $2, $3) AND (source_namespace = $4 OR target_namespace = $4)', ['releaseContains', 'deployedAs', 'builtAs', svc]))[0].count);
    const baselineIdempotencyCount = Number((await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM mutation_idempotency_keys WHERE namespace = $1', [svc]))[0].count);

    const manifestWithUnknownPredicate = {
      ...baseManifest,
      contains: [{ predicate: 'unknownPredicate' as unknown as 'releaseContains', target: { namespace: componentNs, logicalId: 'c1' } }],
    };
    let threw: any = null;
    try {
      await ctx.command.run(manifestWithUnknownPredicate, ctx);
    } catch (error) {
      threw = error;
    }
    expect(threw).not.toBeNull();
    expect(threw.code).toBe('RELEASE_MANIFEST_PREDICATE_UNDEFINED');

    const finalLogicalCount = Number((await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM logical_records WHERE namespace = $1', [svc]))[0].count);
    const finalAssertionCount = Number((await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM relationship_assertions WHERE predicate IN ($1, $2, $3) AND (source_namespace = $4 OR target_namespace = $4)', ['releaseContains', 'deployedAs', 'builtAs', svc]))[0].count);
    const finalIdempotencyCount = Number((await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM mutation_idempotency_keys WHERE namespace = $1', [svc]))[0].count);
    expect(finalLogicalCount).toBe(baselineLogicalCount);
    expect(finalAssertionCount).toBe(baselineAssertionCount);
    expect(finalIdempotencyCount).toBe(baselineIdempotencyCount);
  });

  it('namespace-absence teardown: after resetFixtures the three test namespaces are absent', async () => {
    await resetFixtures();
    const remaining = await storage.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM namespaces WHERE name IN ($1, $2, $3)', [svc, buildNs, componentNs]);
    expect(remaining).toEqual([{ count: '0' }]);
  });
});
