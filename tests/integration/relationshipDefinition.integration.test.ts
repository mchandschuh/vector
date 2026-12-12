import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type VdbResolvedConfig } from '../../src/core/config/configTypes.js';
import { SystemClock } from '../../src/core/contracts/Clock.js';
import { DefaultIdGenerator } from '../../src/core/ids/DefaultIdGenerator.js';
import { PostgresActiveRelationshipDefinitionRepository, PostgresRelationshipDefinitionResolver, ProtectedRelationshipDefinitionError, PROTECTED_CORE_DEFAULT_RELATIONSHIP_DEFINITION, PROTECTED_CORE_EVIDENTIARY_DEFAULT_RELATIONSHIP_DEFINITION, RelationshipDefinitionService, RelationshipDefinitionValidationError } from '../../src/core/relationships/index.js';
import { RegistryCollisionError } from '../../src/core/contracts/RegistryCollisionError.js';
import { InMemoryModuleRegistry, ModuleInstallationInUseError, PostgresModuleInstallationService } from '../../src/core/modules/index.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';
const config: VdbResolvedConfig = { provider: 'postgresql', database: { host: process.env.VDB_DB_HOST || 'localhost', port: Number(process.env.VDB_DB_PORT || 5432), database: process.env.VDB_DB_NAME || 'vdb_test', user: process.env.VDB_DB_USER || 'postgres', password: process.env.VDB_DB_PASSWORD || '', ssl: false }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'info', format: 'text' }, resolvedAt: new Date() };

(skip ? describe.skip : describe)('relationship definition installation and resolution', () => {
  let storage: PostgresStorageProvider; let definitions: RelationshipDefinitionService;
  const ref = (logicalId: string) => ({ namespace: 'policy-test', logicalId });
  beforeAll(async () => { storage = new PostgresStorageProvider(config); await storage.migrate(); definitions = new RelationshipDefinitionService(storage, new DefaultIdGenerator(), new SystemClock()); });
  afterAll(async () => { await storage.close(); });
  beforeEach(async () => { await storage.withTransaction(async (tx) => { await tx.execute("SELECT set_config('vector.allow_temporal_purge', 'on', true)"); await tx.execute('DELETE FROM projection_work'); await tx.execute('DELETE FROM projection_watermarks'); await tx.execute('DELETE FROM relationship_lifecycle_events'); await tx.execute('DELETE FROM temporal_relationship_revisions'); await tx.execute('DELETE FROM temporal_relationship_segments'); }); await storage.execute('DELETE FROM assertion_evidence_refs'); await storage.execute('DELETE FROM relationship_assertions'); await storage.execute('DELETE FROM relationships'); await storage.execute('DELETE FROM active_relationship_definitions'); await storage.execute('DELETE FROM temporal_backfill_repairs'); await storage.execute("DELETE FROM record_versions WHERE logical_type = 'relationship-type-definition'"); await storage.execute("DELETE FROM logical_records WHERE logical_type = 'relationship-type-definition'"); await storage.execute("DELETE FROM namespaces WHERE name <> 'default'"); await storage.execute('INSERT INTO namespaces (name) VALUES ($1)', ['policy-test']); await definitions.install({ namespace: 'default', definition: PROTECTED_CORE_DEFAULT_RELATIONSHIP_DEFINITION, installedBy: 'core-bootstrap', allowProtectedCoreDefault: true }); await definitions.install({ namespace: 'default', definition: PROTECTED_CORE_EVIDENTIARY_DEFAULT_RELATIONSHIP_DEFINITION, installedBy: 'core-bootstrap', allowProtectedCoreDefault: true }); });

  it('resolves exact, category-matched namespace default, then category-matched protected core default with trace provenance', async () => {
    await definitions.install({ namespace: 'policy-test', installedBy: 'test', definition: { logicalId: 'local-default', isDefault: true, category: 'logical', ownerModuleId: 'demo', ownerModuleVersion: '1.0.0' } });
    await definitions.install({ namespace: 'policy-test', installedBy: 'test', definition: { logicalId: 'exact', predicate: 'blocks', category: 'logical', ownerModuleId: 'demo', ownerModuleVersion: '1.0.0' } });
    const resolver = new PostgresRelationshipDefinitionResolver(storage);
    await expect(resolver.resolve({ namespace: 'policy-test', predicate: 'blocks', category: 'logical', source: ref('a'), sourceLogicalType: 'thing', target: ref('b'), targetLogicalType: 'thing', operation: 'create' })).resolves.toMatchObject({ definition: { logicalId: 'exact' }, source: { kind: 'namespace-exact' }, resolutionTrace: [{ kind: 'namespace-exact', outcome: 'selected' }] });
    await expect(resolver.resolve({ namespace: 'policy-test', predicate: 'unknown', category: 'logical', source: ref('a'), sourceLogicalType: 'thing', target: ref('b'), targetLogicalType: 'thing', operation: 'create' })).resolves.toMatchObject({ definition: { logicalId: 'local-default' }, source: { kind: 'namespace-default' }, resolutionTrace: [{ outcome: 'not-found' }, { kind: 'namespace-default', outcome: 'selected' }] });
    await storage.execute('DELETE FROM active_relationship_definitions WHERE namespace = $1', ['policy-test']);
    resolver.invalidate('policy-test');
    await expect(resolver.resolve({ namespace: 'policy-test', predicate: 'unknown', category: 'logical', source: ref('a'), sourceLogicalType: 'thing', target: ref('b'), targetLogicalType: 'thing', operation: 'create' })).resolves.toMatchObject({ definition: { logicalId: 'relationship_definition_core_default' }, source: { kind: 'core-default' } });
    await expect(resolver.resolve({ namespace: 'policy-test', predicate: 'supportedBy', category: 'evidentiary', source: ref('a'), sourceLogicalType: 'thing', target: ref('b'), targetLogicalType: 'thing', operation: 'create' })).resolves.toMatchObject({ definition: { logicalId: 'relationship_definition_core_evidentiary_default', category: 'evidentiary' }, source: { kind: 'core-default' } });
  });

  it('permits one local default per category while retaining category-specific ownership selectors', async () => {
    await definitions.install({ namespace: 'policy-test', installedBy: 'test', definition: { logicalId: 'local-logical-default', isDefault: true, category: 'logical', ownerModuleId: 'demo', ownerModuleVersion: '1.0.0' } });
    await definitions.install({ namespace: 'policy-test', installedBy: 'test', definition: { logicalId: 'local-evidentiary-default', isDefault: true, category: 'evidentiary', ownerModuleId: 'demo', ownerModuleVersion: '1.0.0' } });
    expect(await storage.query('SELECT definition_logical_id, category FROM active_relationship_definitions WHERE namespace = $1 AND is_default = true ORDER BY category', ['policy-test'])).toEqual([
      { definition_logical_id: 'local-evidentiary-default', category: 'evidentiary' },
      { definition_logical_id: 'local-logical-default', category: 'logical' },
    ]);
    await expect(definitions.install({ namespace: 'policy-test', installedBy: 'test', definition: { logicalId: 'takeover-evidentiary-default', isDefault: true, category: 'evidentiary', ownerModuleId: 'other', ownerModuleVersion: '1.0.0' } })).rejects.toMatchObject({ details: { key: 'default:evidentiary' } });
  });

  it('atomically installs schema and policy contributions and rolls both back on a rejected policy', async () => {
    const registry = new InMemoryModuleRegistry();
    const module = { apiVersion: 1 as const, id: 'fixture-module', version: '1.0.0', describe: 'fixture', commands: [], validators: [], schemas: [{ logicalId: 'fixture-schema', targetLogicalType: 'fixture', title: 'Fixture schema', summary: 'Fixture', content: 'Fixture', jsonSchema: { type: 'object' }, artifactPath: 'fixture.schema.json', moduleId: 'fixture-module', moduleVersion: '1.0.0', metadata: {} }], relationshipDefinitions: [{ artifactPath: 'fixture.definition.json', definition: { logicalId: 'fixture-policy', predicate: 'fixtureRel', category: 'logical' as const, ownerModuleId: 'fixture-module', ownerModuleVersion: '1.0.0' } }] };
    registry.register({ module, source: { moduleId: 'fixture-module', moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: '/trusted/fixture', canonicalSourceLocation: '/trusted/fixture', entrypoint: 'index.js', apiVersion: 1, verifiedAt: '2026-01-01T00:00:00.000Z', discovery: 'bootstrap-configured' } });
    const installer = new PostgresModuleInstallationService(storage, registry, new DefaultIdGenerator(), new SystemClock(), undefined, { assertInstallable: async () => {} });
    const first = await installer.install({ namespace: 'policy-test', moduleId: 'fixture-module' });
    expect(first).toMatchObject({ outcome: 'installed', installedSchemaLogicalIds: ['fixture-schema'], installedRelationshipDefinitionLogicalIds: ['fixture-policy'], installation: { canonicalSourceLocation: '/trusted/fixture' } });
    expect(first.installation.installationLogicalId).toMatch(/^log_/);
    const repeat = await installer.install({ namespace: 'policy-test', moduleId: 'fixture-module' });
    expect(repeat.outcome).toBe('unchanged');
    expect(repeat.installation.installationLogicalId).toBe(first.installation.installationLogicalId);
    await expect(installer.list('policy-test')).resolves.toEqual([expect.objectContaining({ installationLogicalId: first.installation.installationLogicalId, sourceLocation: '/trusted/fixture', canonicalSourceLocation: '/trusted/fixture' })]);
    await expect(installer.transitionStatus({ namespace: 'policy-test', moduleId: 'fixture-module', targetStatus: 'disabled', changedBy: 'test' })).resolves.toMatchObject({ outcome: 'changed', installation: { installationLogicalId: first.installation.installationLogicalId, status: 'disabled' } });
    await expect(installer.purge({ namespace: 'policy-test', moduleId: 'fixture-module' })).rejects.toMatchObject({ details: { dependencies: { activeDefinitionProjections: 1, currentModuleSchemas: 1 } } } satisfies Partial<ModuleInstallationInUseError>);
    expect(await storage.query('SELECT status, installation_logical_id FROM installed_modules WHERE namespace = $1 AND module_id = $2', ['policy-test', 'fixture-module'])).toEqual([{ status: 'disabled', installation_logical_id: first.installation.installationLogicalId }]);
    expect(await storage.query('SELECT definition_logical_id FROM active_relationship_definitions WHERE namespace = $1 AND module_id = $2', ['policy-test', 'fixture-module'])).toEqual([{ definition_logical_id: 'fixture-policy' }]);
    await expect(installer.install({ namespace: 'policy-test', moduleId: 'fixture-module' })).resolves.toMatchObject({ installation: { installationLogicalId: first.installation.installationLogicalId, status: 'active' } });
    const broken = { ...module, id: 'broken-module', schemas: [{ ...module.schemas[0], logicalId: 'rolled-schema', targetLogicalType: 'rolled-fixture', moduleId: 'broken-module' }], relationshipDefinitions: [{ artifactPath: 'broken.definition.json', definition: { logicalId: 'broken-policy', predicate: 'broken', category: 'logical' as const, semanticFamily: 'Bad family', ownerModuleId: 'broken-module', ownerModuleVersion: '1.0.0' } }] };
    registry.register({ module: broken, source: { moduleId: 'broken-module', moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: '/trusted/broken', canonicalSourceLocation: '/trusted/broken', entrypoint: 'index.js', apiVersion: 1, verifiedAt: '2026-01-01T00:00:00.000Z', discovery: 'bootstrap-configured' } });
    await expect(installer.install({ namespace: 'policy-test', moduleId: 'broken-module' })).rejects.toBeInstanceOf(RelationshipDefinitionValidationError);
    expect(await storage.query('SELECT * FROM logical_records WHERE namespace = $1 AND logical_id = $2', ['policy-test', 'rolled-schema'])).toEqual([]);
    expect(await storage.query('SELECT * FROM installed_modules WHERE namespace = $1 AND module_id = $2', ['policy-test', 'broken-module'])).toEqual([]);
    expect(await storage.query('SELECT * FROM schema_revalidation_reports WHERE namespace = $1 AND schema_logical_id = $2', ['policy-test', 'rolled-schema'])).toEqual([]);
  });

  it('rolls an incompatible same-module Phase 1-to-2 upgrade back to every prior active projection', async () => {
    const registry = new InMemoryModuleRegistry();
    const source = { moduleId: 'sample-upgrade-fixture', sourceKind: 'local-path' as const, sourceLocation: '/trusted/sample-v1', canonicalSourceLocation: '/trusted/sample-v1', entrypoint: 'index.js', apiVersion: 1 as const, verifiedAt: '2026-01-01T00:00:00.000Z', discovery: 'bootstrap-configured' as const };
    const phaseOne = { apiVersion: 1 as const, id: 'sample-upgrade-fixture', version: '1.0.0', describe: 'Sample Phase 1 fixture', commands: [], validators: [], schemas: [{ logicalId: 'sample-upgrade-execution-schema', targetLogicalType: 'upgrade-execution', title: 'Phase 1 execution', summary: 'Phase 1 execution schema', content: 'Phase 1 execution schema', jsonSchema: { type: 'object', required: ['phaseOne'], properties: { phaseOne: { type: 'string' } }, additionalProperties: false }, artifactPath: 'schemas/execution.json', moduleId: 'sample-upgrade-fixture', moduleVersion: '1.0.0', metadata: {} }], relationshipDefinitions: [{ artifactPath: 'relationships/executes.json', definition: { logicalId: 'sample-upgrade-executes', predicate: 'upgradeExecutes', category: 'logical' as const, ownerModuleId: 'sample-upgrade-fixture', ownerModuleVersion: '1.0.0' } }] };
    registry.register({ module: phaseOne, source: { ...source, moduleVersion: '1.0.0' } });
    const installer = new PostgresModuleInstallationService(storage, registry, new DefaultIdGenerator(), new SystemClock(), undefined, { assertInstallable: async () => {} });
    const installed = await installer.install({ namespace: 'policy-test', moduleId: phaseOne.id });
    const [phaseOneSchema] = await storage.query<{ current_record_id: string }>(`SELECT current_record_id FROM logical_records WHERE namespace = 'policy-test' AND logical_id = 'sample-upgrade-execution-schema'`);

    await storage.execute(`INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at) VALUES ('phase-one-execution', 'policy-test', 'upgrade-execution', 'user', 'phase-one-execution-v1', 1, NOW(), 'test', NOW())`);
    await storage.execute(`INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, payload, metadata, tags, schema_logical_id, schema_record_id, schema_version, schema_namespace, schema_resolution, evidence_mode, embedding_state, created_at, created_by) VALUES ('phase-one-execution-v1', 'phase-one-execution', 'policy-test', 'upgrade-execution', 'user', 1, true, 'active', '{"phaseOne":"preserved"}', '{}', '{}', 'sample-upgrade-execution-schema', $1, 1, 'policy-test', 'local', 'none-explicit', 'pending', NOW(), 'test')`, [phaseOneSchema.current_record_id]);

    const phaseTwo = { ...phaseOne, version: '2.0.0', schemas: [{ ...phaseOne.schemas[0], title: 'Phase 2 execution', moduleVersion: '2.0.0', jsonSchema: { type: 'object', required: ['phaseTwoRequired'], properties: { phaseTwoRequired: { type: 'string' } }, additionalProperties: false } }], relationshipDefinitions: [{ ...phaseOne.relationshipDefinitions[0], definition: { ...phaseOne.relationshipDefinitions[0].definition, ownerModuleVersion: '2.0.0' } }] };
    const upgradeRegistry = { get: (moduleId: string) => moduleId === phaseOne.id ? { module: phaseTwo, source: { ...source, moduleVersion: '2.0.0', sourceLocation: '/trusted/sample-v2', canonicalSourceLocation: '/trusted/sample-v2' } } : undefined };
    const upgrade = new PostgresModuleInstallationService(storage, upgradeRegistry, new DefaultIdGenerator(), new SystemClock(), undefined, { assertInstallable: async () => {} });

    await expect(upgrade.install({ namespace: 'policy-test', moduleId: phaseOne.id })).rejects.toMatchObject({ code: 'SCHEMA_VALIDATION_FAILED' });
    expect(await storage.query(`SELECT module_version, canonical_source_location FROM installed_modules WHERE namespace = 'policy-test' AND module_id = 'sample-upgrade-fixture'`)).toEqual([{ module_version: '1.0.0', canonical_source_location: '/trusted/sample-v1' }]);
    expect(await storage.query(`SELECT current_record_id, latest_version FROM logical_records WHERE namespace = 'policy-test' AND logical_id = 'sample-upgrade-execution-schema'`)).toEqual([{ current_record_id: phaseOneSchema.current_record_id, latest_version: 1 }]);
    expect(await storage.query(`SELECT policy->>'ownerModuleVersion' AS owner_module_version FROM active_relationship_definitions WHERE namespace = 'policy-test' AND definition_logical_id = 'sample-upgrade-executes'`)).toEqual([{ owner_module_version: '1.0.0' }]);
    expect(await storage.query(`SELECT record_id, is_current, status FROM record_versions WHERE record_id = 'phase-one-execution-v1'`)).toEqual([{ record_id: 'phase-one-execution-v1', is_current: true, status: 'active' }]);
    expect(await storage.query(`SELECT outcome, invalid_count FROM schema_revalidation_reports WHERE namespace = 'policy-test' AND schema_logical_id = 'sample-upgrade-execution-schema'`)).toEqual([{ outcome: 'compatible', invalid_count: 0 }]);
  });

  it('serializes competing installation and definition-selector writers without duplicate active rows', async () => {
    const registry = new InMemoryModuleRegistry();
    const module = { apiVersion: 1 as const, id: 'race-module', version: '1.0.0', describe: 'race', commands: [], validators: [], schemas: [{ logicalId: 'race-schema', targetLogicalType: 'race', title: 'Race schema', summary: 'Race', content: 'Race', jsonSchema: { type: 'object' }, artifactPath: 'race.schema.json', moduleId: 'race-module', moduleVersion: '1.0.0', metadata: {} }], relationshipDefinitions: [{ artifactPath: 'race.definition.json', definition: { logicalId: 'race-policy', predicate: 'racePredicate', category: 'logical' as const, ownerModuleId: 'race-module', ownerModuleVersion: '1.0.0' } }] };
    registry.register({ module, source: { moduleId: 'race-module', moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: '/trusted/race', canonicalSourceLocation: '/trusted/race', entrypoint: 'index.js', apiVersion: 1, verifiedAt: '2026-01-01T00:00:00.000Z', discovery: 'bootstrap-configured' } });
    const installer = new PostgresModuleInstallationService(storage, registry, new DefaultIdGenerator(), new SystemClock(), undefined, { assertInstallable: async () => {} });
    const installs = await Promise.all([installer.install({ namespace: 'policy-test', moduleId: 'race-module' }), installer.install({ namespace: 'policy-test', moduleId: 'race-module' })]);
    expect(installs.map((result) => result.outcome).sort()).toEqual(['installed', 'unchanged']);
    expect(await storage.query('SELECT module_id FROM installed_modules WHERE namespace = $1 AND module_id = $2', ['policy-test', 'race-module'])).toEqual([{ module_id: 'race-module' }]);
    expect(await storage.query('SELECT definition_logical_id FROM active_relationship_definitions WHERE namespace = $1 AND predicate = $2', ['policy-test', 'racePredicate'])).toEqual([{ definition_logical_id: 'race-policy' }]);

    const competing = await Promise.allSettled([
      definitions.install({ namespace: 'policy-test', installedBy: 'race', definition: { logicalId: 'selector-owner-a', predicate: 'selectorRace', category: 'logical', ownerModuleId: 'owner-a', ownerModuleVersion: '1.0.0' } }),
      definitions.install({ namespace: 'policy-test', installedBy: 'race', definition: { logicalId: 'selector-owner-b', predicate: 'selectorRace', category: 'logical', ownerModuleId: 'owner-b', ownerModuleVersion: '1.0.0' } }),
    ]);
    expect(competing.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(competing.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect(await storage.query('SELECT count(*)::int AS count FROM active_relationship_definitions WHERE namespace = $1 AND predicate = $2', ['policy-test', 'selectorRace'])).toEqual([{ count: 1 }]);
  });

  it('refuses module installation schema takeover of an unrelated local user schema target', async () => {
    await storage.execute(`INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at) VALUES ('user-task-schema', 'policy-test', 'schema', 'system', 'user-task-schema-v1', 1, NOW(), 'user', NOW())`);
    await storage.execute(`INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, payload, metadata, tags, evidence_mode, embedding_state, created_at, created_by) VALUES ('user-task-schema-v1', 'user-task-schema', 'policy-test', 'schema', 'system', 1, true, 'active', $1, '{}', '{}', 'none-explicit', 'pending', NOW(), 'user')`, [JSON.stringify({ targetLogicalType: 'protected-task', schemaFormat: 'json-schema', schemaDialect: 'https://json-schema.org/draft/2020-12/schema', jsonSchema: { type: 'object' } })]);
    const registry = new InMemoryModuleRegistry();
    const module = { apiVersion: 1 as const, id: 'takeover-module', version: '1.0.0', describe: 'takeover', commands: [], validators: [], schemas: [{ logicalId: 'module-task-schema', targetLogicalType: 'protected-task', title: 'Module task schema', summary: 'Module', content: 'Module', jsonSchema: { type: 'object' }, artifactPath: 'module.schema.json', moduleId: 'takeover-module', moduleVersion: '1.0.0', metadata: {} }], relationshipDefinitions: [] };
    registry.register({ module, source: { moduleId: 'takeover-module', moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: '/trusted/takeover', canonicalSourceLocation: '/trusted/takeover', entrypoint: 'index.js', apiVersion: 1, verifiedAt: '2026-01-01T00:00:00.000Z', discovery: 'bootstrap-configured' } });
    await expect(new PostgresModuleInstallationService(storage, registry, new DefaultIdGenerator(), new SystemClock(), undefined, { assertInstallable: async () => {} }).install({ namespace: 'policy-test', moduleId: 'takeover-module' })).rejects.toMatchObject({ details: { kind: 'schema-target-type', existing: { source: 'schema' } } } satisfies Partial<RegistryCollisionError>);
    expect(await storage.query(`SELECT logical_id FROM logical_records WHERE namespace = 'policy-test' AND logical_id = 'module-task-schema'`)).toEqual([]);
  });

  it('rejects invalid/protected writes without changing projection and idempotently reconciles identical definitions', async () => {
    const invalid = { logicalId: 'bad', predicate: 'bad', category: 'logical' as const, semanticFamily: 'Bad family', ownerModuleId: 'demo', ownerModuleVersion: '1.0.0' };
    await expect(definitions.install({ namespace: 'policy-test', definition: invalid, installedBy: 'test' })).rejects.toBeInstanceOf(RelationshipDefinitionValidationError);
    expect(await storage.query('SELECT * FROM active_relationship_definitions WHERE namespace = $1', ['policy-test'])).toEqual([]);
    const invalidCarryPolicy = { logicalId: 'bad-policy', predicate: 'badPolicy', category: 'logical' as const, carryPolicy: 'invented', ownerModuleId: 'demo', ownerModuleVersion: '1.0.0' };
    await expect(definitions.install({ namespace: 'policy-test', definition: invalidCarryPolicy as never, installedBy: 'test' })).rejects.toBeInstanceOf(RelationshipDefinitionValidationError);
    expect(await storage.query('SELECT * FROM active_relationship_definitions WHERE namespace = $1', ['policy-test'])).toEqual([]);
    await expect(definitions.install({ namespace: 'policy-test', definition: PROTECTED_CORE_DEFAULT_RELATIONSHIP_DEFINITION, installedBy: 'test' })).rejects.toBeInstanceOf(ProtectedRelationshipDefinitionError);
    const definition = { logicalId: 'same', predicate: 'same', category: 'logical' as const, ownerModuleId: 'demo', ownerModuleVersion: '1.0.0' };
    expect((await definitions.install({ namespace: 'policy-test', definition, installedBy: 'test' })).outcome).toBe('installed');
    expect((await definitions.install({ namespace: 'policy-test', definition, installedBy: 'test' })).outcome).toBe('unchanged');
    await expect(storage.withTransaction(async (tx) => {
      await definitions.installInTransaction(tx, { namespace: 'policy-test', definition: { logicalId: 'rolled-back', predicate: 'rolled-back', category: 'logical', ownerModuleId: 'demo', ownerModuleVersion: '1.0.0' }, installedBy: 'test' });
      throw new Error('inject rollback');
    })).rejects.toThrow('inject rollback');
    expect(await storage.query('SELECT * FROM active_relationship_definitions WHERE namespace = $1 AND definition_logical_id = $2', ['policy-test', 'rolled-back'])).toEqual([]);
  });

  it('rejects predicate and default ownership takeovers while retaining the incumbent projection', async () => {
    const first = { logicalId: 'first-owner', predicate: 'owned', category: 'logical' as const, ownerModuleId: 'alpha', ownerModuleVersion: '1.0.0' };
    await definitions.install({ namespace: 'policy-test', definition: first, installedBy: 'test' });
    await expect(definitions.install({ namespace: 'policy-test', definition: { ...first, logicalId: 'second-owner', ownerModuleId: 'zeta' }, installedBy: 'test' })).rejects.toMatchObject({ details: { kind: 'predicate-definition', key: 'predicate:owned', existing: { definitionLogicalId: 'first-owner', moduleId: 'alpha' } } } satisfies Partial<RegistryCollisionError>);
    expect(await storage.query('SELECT definition_logical_id, module_id FROM active_relationship_definitions WHERE namespace = $1 AND predicate = $2', ['policy-test', 'owned'])).toEqual([{ definition_logical_id: 'first-owner', module_id: 'alpha' }]);
    await definitions.install({ namespace: 'policy-test', definition: { logicalId: 'first-default', isDefault: true, category: 'logical', ownerModuleId: 'alpha', ownerModuleVersion: '1.0.0' }, installedBy: 'test' });
    await expect(definitions.install({ namespace: 'policy-test', definition: { logicalId: 'second-default', isDefault: true, category: 'logical', ownerModuleId: 'zeta', ownerModuleVersion: '1.0.0' }, installedBy: 'test' })).rejects.toBeInstanceOf(RegistryCollisionError);
    expect(await storage.query('SELECT definition_logical_id, module_id FROM active_relationship_definitions WHERE namespace = $1 AND is_default = true', ['policy-test'])).toEqual([{ definition_logical_id: 'first-default', module_id: 'alpha' }]);
  });

  it('atomically restores an explicit immutable policy revision and its active projection', async () => {
    const first = await definitions.install({ namespace: 'policy-test', installedBy: 'test', definition: { logicalId: 'restore-policy', predicate: 'restoreMe', category: 'logical', ownerModuleId: 'demo', ownerModuleVersion: '1.0.0', metadata: { revision: 1 } } });
    const second = await definitions.install({ namespace: 'policy-test', installedBy: 'test', definition: { logicalId: 'restore-policy', predicate: 'restoreMe', category: 'evidentiary', ownerModuleId: 'demo', ownerModuleVersion: '2.0.0', metadata: { revision: 2 } } });
    const resolver = new PostgresRelationshipDefinitionResolver(storage);
    await expect(resolver.resolve({ namespace: 'policy-test', predicate: 'restoreMe', category: 'evidentiary', source: ref('a'), sourceLogicalType: 'thing', target: ref('b'), targetLogicalType: 'thing', operation: 'create' })).resolves.toMatchObject({ definition: { category: 'evidentiary', ownerModuleVersion: '2.0.0' }, source: { definitionVersion: 2 } });

    await storage.withTransaction(async (tx) => {
      await definitions.restoreInTransaction(tx, { namespace: 'policy-test', logicalId: first.logicalId, recordId: first.recordId, restoredBy: 'test' });
      await expect(new PostgresActiveRelationshipDefinitionRepository(tx).findExact('policy-test', 'restoreMe')).resolves.toMatchObject({ definitionRecordId: first.recordId, definitionVersion: 1, definition: { category: 'logical', ownerModuleVersion: '1.0.0' } });
    });
    await expect(resolver.resolve({ namespace: 'policy-test', predicate: 'restoreMe', category: 'logical', source: ref('a'), sourceLogicalType: 'thing', target: ref('b'), targetLogicalType: 'thing', operation: 'create' })).resolves.toMatchObject({ definition: { category: 'logical', ownerModuleVersion: '1.0.0' }, source: { definitionVersion: 1 } });
    expect(await storage.query('SELECT current_record_id, latest_version FROM logical_records WHERE namespace = $1 AND logical_id = $2', ['policy-test', 'restore-policy'])).toEqual([{ current_record_id: first.recordId, latest_version: 2 }]);
    expect(await storage.query('SELECT record_id, is_current, status FROM record_versions WHERE record_id IN ($1, $2) ORDER BY version', [first.recordId, second.recordId])).toEqual([{ record_id: first.recordId, is_current: true, status: 'active' }, { record_id: second.recordId, is_current: false, status: 'superseded' }]);
    const third = await definitions.install({ namespace: 'policy-test', installedBy: 'test', definition: { logicalId: 'restore-policy', predicate: 'restoreMe', category: 'logical', ownerModuleId: 'demo', ownerModuleVersion: '3.0.0', metadata: { revision: 3 } } });
    expect(third.version).toBe(3);

    await expect(storage.withTransaction(async (tx) => { await definitions.restoreInTransaction(tx, { namespace: 'policy-test', logicalId: first.logicalId, recordId: second.recordId, restoredBy: 'test' }); throw new Error('inject rollback'); })).rejects.toThrow('inject rollback');
    expect(await storage.query('SELECT definition_record_id, definition_version FROM active_relationship_definitions WHERE namespace = $1 AND predicate = $2', ['policy-test', 'restoreMe'])).toEqual([{ definition_record_id: third.recordId, definition_version: 3 }]);
  });

  it('invalidates a shared resolver after committed definition lifecycle changes', async () => {
    const resolver = new PostgresRelationshipDefinitionResolver(storage);
    const cachedDefinitions = new RelationshipDefinitionService(storage, new DefaultIdGenerator(), new SystemClock(), undefined, resolver);
    await cachedDefinitions.install({ namespace: 'policy-test', installedBy: 'test', definition: { logicalId: 'cached-policy', predicate: 'cached', category: 'logical', ownerModuleId: 'demo', ownerModuleVersion: '1.0.0' } });
    await expect(resolver.resolve({ namespace: 'policy-test', predicate: 'cached', category: 'logical', source: ref('a'), sourceLogicalType: 'thing', target: ref('b'), targetLogicalType: 'thing', operation: 'create' })).resolves.toMatchObject({ source: { definitionVersion: 1, moduleVersion: '1.0.0' } });
    await cachedDefinitions.install({ namespace: 'policy-test', installedBy: 'test', definition: { logicalId: 'cached-policy', predicate: 'cached', category: 'logical', ownerModuleId: 'demo', ownerModuleVersion: '2.0.0' } });
    await expect(resolver.resolve({ namespace: 'policy-test', predicate: 'cached', category: 'logical', source: ref('a'), sourceLogicalType: 'thing', target: ref('b'), targetLogicalType: 'thing', operation: 'create' })).resolves.toMatchObject({ source: { definitionVersion: 2, moduleVersion: '2.0.0' } });
  });
});
