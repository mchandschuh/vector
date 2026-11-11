import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { VdbResolvedConfig } from '../../../../src/core/config/configTypes.js';
import { PostgresStorageProvider } from '../../../../src/core/storage/postgres/PostgresStorageProvider.js';
import { RecordService } from '../../../../src/core/storage/RecordService.js';
import { DefaultIdGenerator } from '../../../../src/core/ids/DefaultIdGenerator.js';
import { SystemClock } from '../../../../src/core/contracts/Clock.js';
import { createRepositoryAliasCommands } from '../../src/RepositoryAliasCommands.mjs';
import { repositoryAliasAuditProvider } from '../../src/RepositoryAliasAuditProvider.mjs';
import { resolveIntegrationDatabaseConfig } from './testDatabaseConfig.js';

const skip = process.env.SKIP_INTEGRATION_TESTS === '1';

/**
 * Two-namespace gold fixture for the SDLC repository-alias collision
 * detection + explicit merge (P4-10). Proves:
 *   - detection is reported as an audit finding without altering any
 *     data (no row-count change in logical_records / record_versions /
 *     relationship_assertions / mutation_idempotency_keys);
 *   - a re-run of detection does not advance the alias's reconciliation
 *     status;
 *   - a completed merge produces an attributed forward-version with
 *     before/after identity (record_versions row count +1, new version
 *     carries reconciliationStatus: 'confirmed-duplicate' and
 *     metadata.audit.mergedInto);
 *   - pre-existing relationship_assertions pointing at the alias survive
 *     byte-for-byte;
 *   - namespace-absence teardown `COUNT(*) == 0`.
 *
 * Records are seeded directly via SQL because `Component`,
 * `ExternalDependency`, and `RepositoryAlias` schemas are still
 * `future-reserved` (P4-03 promotion rule) — the same approach used by
 * `tests/integration/federatedTraversal.integration.test.ts` and
 * `tests/integration/sharedLibraryImpact.integration.test.ts`.
 */
(skip ? describe.skip : describe)('repository alias collision and explicit merge (real PostgreSQL, P4-10)', () => {
  let storage: PostgresStorageProvider;
  let records: RecordService;
  const aliasNs = 'racm-lib-auth-mirror';
  const canonicalNs = 'racm-lib-auth';
  const fixtureAliasLogicalId = 'auth-sdk-alias';
  const fixtureCanonicalLogicalId = 'auth-sdk';
  const fixtureAliasUrl = 'https://github.com/org/auth-sdk';
  const fixtureProvider = 'github';

  beforeAll(async () => {
    const config: VdbResolvedConfig = resolveIntegrationDatabaseConfig();
    storage = new PostgresStorageProvider(config);
    await storage.migrate();
    const ids = new DefaultIdGenerator();
    const clock = new SystemClock();
    records = new RecordService(storage, ids, clock);
  });

  afterAll(async () => {
    await resetFixtures();
    await storage.close();
  });

  async function resetFixtures(): Promise<void> {
    await storage.execute('DELETE FROM relationship_assertions WHERE namespace IN ($1, $2) OR source_namespace IN ($1, $2) OR target_namespace IN ($1, $2)', [aliasNs, canonicalNs]);
    await storage.execute('DELETE FROM record_versions WHERE namespace IN ($1, $2)', [aliasNs, canonicalNs]);
    await storage.execute('DELETE FROM logical_records WHERE namespace IN ($1, $2)', [aliasNs, canonicalNs]);
    await storage.execute('DELETE FROM namespaces WHERE name IN ($1, $2)', [aliasNs, canonicalNs]);
  }

  beforeEach(async () => {
    await resetFixtures();
    await storage.execute('INSERT INTO namespaces (name) VALUES ($1), ($2)', [aliasNs, canonicalNs]);
    await insertRecord(canonicalNs, fixtureCanonicalLogicalId, 'external-dependency', { provider: fixtureProvider, aliasUrl: fixtureAliasUrl, version: '1.0.0' });
    await insertRecord(aliasNs, fixtureAliasLogicalId, 'repository-alias', {
      canonicalCandidate: { namespace: canonicalNs, logicalId: fixtureCanonicalLogicalId },
      aliasUrl: fixtureAliasUrl,
      provider: fixtureProvider,
      reconciliationStatus: 'unreviewed',
    });
    await insertRecord(aliasNs, 'alias-consumer-component', 'component', { version: '1.0.0' });
    await insertRecord(aliasNs, 'definition', 'relationship-type-definition', { predicate: 'dependsOn', sourceType: 'component', targetType: 'repository-alias' });
    await insertAssertion('a-alias-consumer', aliasNs, 'alias-consumer-component', aliasNs, fixtureAliasLogicalId);
  });

  async function insertRecord(namespace: string, logicalId: string, logicalType: string, payload: Record<string, unknown>): Promise<void> {
    const recordId = `${logicalId}-v1-${namespace}`;
    await storage.execute(
      `INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at)
       VALUES ($1, $2, $3, 'user', $4, 1, NOW(), 'test', NOW())`,
      [logicalId, namespace, logicalType, recordId],
    );
    await storage.execute(
      `INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, payload, metadata, tags, evidence_mode, embedding_state, created_at, created_by)
       VALUES ($1, $2, $3, $4, 'user', 1, true, 'active', $5::jsonb, '{}'::jsonb, '{}', 'none-explicit', 'pending', NOW(), 'test')`,
      [recordId, logicalId, namespace, logicalType, JSON.stringify(payload)],
    );
  }

  async function insertAssertion(assertionId: string, sourceNamespace: string, sourceLogicalId: string, targetNamespace: string, targetLogicalId: string): Promise<void> {
    await storage.execute(
      `INSERT INTO relationship_assertions (assertion_id, namespace, predicate, category, source_namespace, source_logical_id, source_record_id, target_namespace, target_logical_id, target_record_id, definition_logical_id, definition_record_id, owner_module_id, owner_module_version, actor_kind, actor_id, metadata, created_at, cross_namespace)
       VALUES ($1, $2, 'dependsOn', 'logical', $3, $4, $5, $6, $7, $8, 'definition', $9, 'test', '1', 'service', 'test', '{}'::jsonb, NOW(), false)`,
      [
        assertionId,
        sourceNamespace,
        sourceNamespace,
        sourceLogicalId,
        `${sourceLogicalId}-v1-${sourceNamespace}`,
        targetNamespace,
        targetLogicalId,
        `${targetLogicalId}-v1-${targetNamespace}`,
        `definition-v1-${sourceNamespace}`,
      ],
    );
  }

  async function countRows(query: string, params: unknown[]): Promise<number> {
    const result = await storage.query<{ count: string }>(query, params);
    return Number(result[0]?.count ?? 0);
  }

  function buildContext(): any {
    const [detectCmd, mergeCmd] = createRepositoryAliasCommands({ moduleId: 'sdlc', moduleVersion: '1.0.0', moduleRoot: process.cwd(), config: { cwd: process.cwd(), modules: { trustedLocalRoots: [process.cwd()] } } });
    return {
      namespace: aliasNs,
      records,
      clock: { now: () => '2026-09-11T01:02:03.000Z' },
      detectCmd,
      mergeCmd,
    };
  }

  it('detection reports findings without altering any data (no row-count change)', async () => {
    const ctx = buildContext();
    const baseline = {
      logical_records: await countRows('SELECT COUNT(*) as count FROM logical_records WHERE namespace IN ($1, $2)', [aliasNs, canonicalNs]),
      record_versions: await countRows('SELECT COUNT(*) as count FROM record_versions WHERE namespace IN ($1, $2)', [aliasNs, canonicalNs]),
      relationship_assertions: await countRows('SELECT COUNT(*) as count FROM relationship_assertions WHERE namespace IN ($1, $2) OR source_namespace IN ($1, $2) OR target_namespace IN ($1, $2)', [aliasNs, canonicalNs]),
      mutation_idempotency_keys: await countRows('SELECT COUNT(*) as count FROM mutation_idempotency_keys WHERE namespace IN ($1, $2)', [aliasNs, canonicalNs]),
    };

    const detectResult = await ctx.detectCmd.run({}, ctx);
    expect(detectResult.status).toBe('detected');
    expect(detectResult.persisted).toBe(false);
    expect(detectResult.scannedRecordCount).toBeGreaterThan(0);
    expect(detectResult.findings).toHaveLength(1);
    const [finding] = detectResult.findings;
    expect(finding.aliasRef).toEqual({ namespace: aliasNs, logicalId: fixtureAliasLogicalId });
    expect(finding.canonicalCandidateRef).toEqual({ namespace: canonicalNs, logicalId: fixtureCanonicalLogicalId });
    expect(finding.provider).toBe(fixtureProvider);
    expect(finding.normalizedUrl).toBe(fixtureAliasUrl);

    const afterDetect = {
      logical_records: await countRows('SELECT COUNT(*) as count FROM logical_records WHERE namespace IN ($1, $2)', [aliasNs, canonicalNs]),
      record_versions: await countRows('SELECT COUNT(*) as count FROM record_versions WHERE namespace IN ($1, $2)', [aliasNs, canonicalNs]),
      relationship_assertions: await countRows('SELECT COUNT(*) as count FROM relationship_assertions WHERE namespace IN ($1, $2) OR source_namespace IN ($1, $2) OR target_namespace IN ($1, $2)', [aliasNs, canonicalNs]),
      mutation_idempotency_keys: await countRows('SELECT COUNT(*) as count FROM mutation_idempotency_keys WHERE namespace IN ($1, $2)', [aliasNs, canonicalNs]),
    };
    expect(afterDetect).toEqual(baseline);
  });

  it('repeated detection does not advance the alias reconciliation status', async () => {
    const ctx = buildContext();
    await ctx.detectCmd.run({}, ctx);
    await ctx.detectCmd.run({}, ctx);
    const versions = await storage.query<{ version: number; reconciliation_status: string | null }>(
      `SELECT version, payload->>'reconciliationStatus' AS reconciliation_status FROM record_versions WHERE namespace = $1 AND logical_id = $2 ORDER BY version`,
      [aliasNs, fixtureAliasLogicalId],
    );
    expect(versions).toHaveLength(1);
    expect(versions[0].reconciliation_status).toBe('unreviewed');
  });

  it('the audit provider emits an ALIAS_COLLISION_DETECTED finding for the unreviewed collision', async () => {
    const aliasRecords = await records.list({ namespace: aliasNs, logicalType: 'repository-alias' });
    const canonicalRecords = await records.list({ namespace: canonicalNs, logicalType: 'external-dependency' });
    const recordsInScope = [...aliasRecords.records, ...canonicalRecords.records];
    const findings = repositoryAliasAuditProvider.audit({ records: recordsInScope });
    expect(findings).toHaveLength(1);
    const [finding] = findings;
    expect(finding.code).toBe('ALIAS_COLLISION_DETECTED');
    expect(finding.affectedRefs).toContain(`${aliasNs}:${fixtureAliasLogicalId}@current`);
  });

  it('explicit merge produces an attributed forward-version with before/after identity', async () => {
    const ctx = buildContext();
    const baseline = {
      record_versions: await countRows('SELECT COUNT(*) as count FROM record_versions WHERE namespace = $1 AND logical_id = $2', [aliasNs, fixtureAliasLogicalId]),
      relationship_assertions: await countRows(
        'SELECT COUNT(*) as count FROM relationship_assertions WHERE target_namespace = $1 AND target_logical_id = $2',
        [aliasNs, fixtureAliasLogicalId],
      ),
    };

    const result = await ctx.mergeCmd.run({ alias: `${aliasNs}:${fixtureAliasLogicalId}`, into: `${canonicalNs}:${fixtureCanonicalLogicalId}`, actor: 'human:alice', reason: 'Confirmed mirror of canonical auth-sdk' }, ctx);
    expect(result.status).toBe('merged');
    expect(result.persisted).toBe(true);
    expect(result.before.reconciliationStatus).toBe('unreviewed');
    expect(result.before.version).toBe(1);
    expect(result.after.reconciliationStatus).toBe('confirmed-duplicate');
    expect(result.after.version).toBe(2);
    expect(result.after.mergedInto.actor).toBe('human:alice');
    expect(result.after.mergedInto.reason).toBe('Confirmed mirror of canonical auth-sdk');
    expect(result.after.mergedInto.canonicalRef).toEqual({ namespace: canonicalNs, logicalId: fixtureCanonicalLogicalId });
    expect(result.after.mergedInto.beforeIdentity).toEqual({ namespace: aliasNs, logicalId: fixtureAliasLogicalId, version: 1 });
    expect(result.after.mergedInto.afterIdentity).toEqual({ namespace: aliasNs, logicalId: fixtureAliasLogicalId, version: 2 });
    expect(result.after.mergedInto.mergedAt).toBe('2026-09-11T01:02:03.000Z');

    const versions = await storage.query<{ version: number; reconciliation_status: string | null; merged_actor: string | null; merged_reason: string | null }>(
      `SELECT version, payload->>'reconciliationStatus' AS reconciliation_status,
              metadata->'audit'->'mergedInto'->>'actor' AS merged_actor,
              metadata->'audit'->'mergedInto'->>'reason' AS merged_reason
       FROM record_versions WHERE namespace = $1 AND logical_id = $2 ORDER BY version`,
      [aliasNs, fixtureAliasLogicalId],
    );
    expect(versions).toHaveLength(2);
    expect(versions[0].reconciliation_status).toBe('unreviewed');
    expect(versions[1].reconciliation_status).toBe('confirmed-duplicate');
    expect(versions[1].merged_actor).toBe('human:alice');
    expect(versions[1].merged_reason).toBe('Confirmed mirror of canonical auth-sdk');

    const after = {
      record_versions: await countRows('SELECT COUNT(*) as count FROM record_versions WHERE namespace = $1 AND logical_id = $2', [aliasNs, fixtureAliasLogicalId]),
      relationship_assertions: await countRows(
        'SELECT COUNT(*) as count FROM relationship_assertions WHERE target_namespace = $1 AND target_logical_id = $2',
        [aliasNs, fixtureAliasLogicalId],
      ),
    };
    expect(after.record_versions).toBe(baseline.record_versions + 1);
    expect(after.relationship_assertions).toBe(baseline.relationship_assertions);

    const assertion = await storage.query<{ assertion_id: string; predicate: string; source_logical_id: string; target_logical_id: string }>(
      `SELECT assertion_id, predicate, source_logical_id, target_logical_id FROM relationship_assertions WHERE target_namespace = $1 AND target_logical_id = $2`,
      [aliasNs, fixtureAliasLogicalId],
    );
    expect(assertion).toHaveLength(1);
    expect(assertion[0].assertion_id).toBe('a-alias-consumer');
    expect(assertion[0].predicate).toBe('dependsOn');
    expect(assertion[0].source_logical_id).toBe('alias-consumer-component');
    expect(assertion[0].target_logical_id).toBe(fixtureAliasLogicalId);
  });

  it('dry-run merge returns the planned envelope without writing', async () => {
    const ctx = buildContext();
    ctx.dryRun = true;
    const baseline = {
      record_versions: await countRows('SELECT COUNT(*) as count FROM record_versions WHERE namespace = $1 AND logical_id = $2', [aliasNs, fixtureAliasLogicalId]),
    };
    const result = await ctx.mergeCmd.run({ alias: `${aliasNs}:${fixtureAliasLogicalId}`, into: `${canonicalNs}:${fixtureCanonicalLogicalId}`, actor: 'human:alice', reason: 'Confirmed mirror' }, ctx);
    expect(result.status).toBe('planned');
    expect(result.persisted).toBe(false);
    expect(result.dryRun).toBe(true);
    expect(result.after.reconciliationStatus).toBe('confirmed-duplicate');
    const after = {
      record_versions: await countRows('SELECT COUNT(*) as count FROM record_versions WHERE namespace = $1 AND logical_id = $2', [aliasNs, fixtureAliasLogicalId]),
    };
    expect(after.record_versions).toBe(baseline.record_versions);
    const versions = await storage.query<{ version: number; reconciliation_status: string | null }>(
      `SELECT version, payload->>'reconciliationStatus' AS reconciliation_status FROM record_versions WHERE namespace = $1 AND logical_id = $2 ORDER BY version`,
      [aliasNs, fixtureAliasLogicalId],
    );
    expect(versions).toHaveLength(1);
    expect(versions[0].reconciliation_status).toBe('unreviewed');
  });

  it('teardown leaves the test namespaces absent (COUNT(*) == 0)', async () => {
    const before = await countRows('SELECT COUNT(*) as count FROM namespaces WHERE name IN ($1, $2)', [aliasNs, canonicalNs]);
    expect(before).toBe(2);
    await resetFixtures();
    const after = await countRows('SELECT COUNT(*) as count FROM namespaces WHERE name IN ($1, $2)', [aliasNs, canonicalNs]);
    expect(after).toBe(0);
  });
});