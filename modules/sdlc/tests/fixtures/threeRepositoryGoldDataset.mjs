/**
 * Three-repository SDLC gold dataset helper (P4-12).
 *
 * Loads `tests/fixtures/sdlc/gold-phase4.json` and exposes pure
 * setup/teardown functions for the F1-F12 superset scenarios documented
 * in `.docs/workflows/sdlc/phases/04/test-plan.md`. This module is the
 * single canonical helper for the shared fixture; integration tests
 * (P4-08 in particular) consume it rather than rolling their own
 * inlined fixture.
 *
 * Non-negotiable boundary: this helper imports nothing from `src/core/`
 * production code. It talks directly to `PostgresStorageProvider`'s
 * public `query` / `execute` methods (mirroring the same SQL pattern
 * the existing per-row integration tests use), and assumes the
 * `Component` / `ExternalDependency` / `Release` / `Deployment` / `Build`
 * / `RepositoryAlias` SDLC schemas remain `future-reserved` in
 * `modules/sdlc/module-catalog.json` per the P4-03 promotion rule.
 */

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const DATASET_URL = new URL('../../../../tests/fixtures/sdlc/gold-phase4.json', import.meta.url);

let _cache = null;

async function _readDataset() {
  if (_cache) return _cache;
  const text = await readFile(DATASET_URL, 'utf8');
  _cache = JSON.parse(text);
  return _cache;
}

/**
 * Load and parse the canonical gold-phase4 dataset.
 * @returns {Promise<object>} the parsed dataset object.
 */
export async function loadGoldPhase4Dataset() {
  return _readDataset();
}

/**
 * Return the full list of fixture namespaces (the same set the teardown
 * query targets). Mechanical proof of F12: any namespace the dataset
 * creates is on this list; the teardown's `SELECT COUNT(*) WHERE name =
 * ANY($1)` targets this list exactly.
 * @returns {Promise<string[]>} the list of namespace names.
 */
export async function listFixtureNamespaces() {
  const dataset = await _readDataset();
  return [...dataset.allNamespaces];
}

async function _seedNamespaces(storage) {
  const dataset = await _readDataset();
  const values = dataset.allNamespaces.map((_, i) => `($${i + 1})`).join(', ');
  await storage.execute(
    `INSERT INTO namespaces (name) VALUES ${values}`,
    dataset.allNamespaces,
  );
}

async function _seedRecords(storage) {
  const dataset = await _readDataset();
  for (const rec of dataset.records) {
    const recordId = `${rec.logicalId}-v1-${rec.namespace}`;
    await storage.execute(
      `INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at)
       VALUES ($1, $2, $3, 'user', $4, 1, NOW(), 'test', NOW())`,
      [rec.logicalId, rec.namespace, rec.logicalType, recordId],
    );
    await storage.execute(
      `INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, metadata, tags, evidence_mode, embedding_state, created_at, created_by)
       VALUES ($1, $2, $3, $4, 'user', 1, true, 'active', '{}', '{}', 'none-explicit', 'pending', NOW(), 'test')`,
      [recordId, rec.logicalId, rec.namespace, rec.logicalType],
    );
  }
}

async function _seedAssertions(storage) {
  const dataset = await _readDataset();
  for (const a of dataset.assertions) {
    const sourceRecordId = `${a.sourceLogicalId}-v1-${a.sourceNamespace}`;
    const targetRecordId = `${a.targetLogicalId}-v1-${a.targetNamespace}`;
    const definitionRecordId = `definition-v1-${a.namespace}`;
    await storage.execute(
      `INSERT INTO relationship_assertions (assertion_id, namespace, predicate, category, source_namespace, source_logical_id, source_record_id, target_namespace, target_logical_id, target_record_id, definition_logical_id, definition_record_id, owner_module_id, owner_module_version, actor_kind, actor_id, metadata, created_at, cross_namespace)
       VALUES ($1, $2, $3, 'logical', $4, $5, $6, $7, $8, $9, 'definition', $10, 'test', '1', 'service', 'test', '{}'::jsonb, NOW(), $11)`,
      [
        a.assertionId,
        a.namespace,
        a.predicate,
        a.sourceNamespace,
        a.sourceLogicalId,
        sourceRecordId,
        a.targetNamespace,
        a.targetLogicalId,
        targetRecordId,
        definitionRecordId,
        a.crossNamespace ? true : false,
      ],
    );
  }
}

/**
 * Seed the full shared fixture into the database.
 * @param {object} args
 * @param {object} args.storage PostgresStorageProvider (must expose `execute`).
 * @param {object} [args.dataset] optional dataset (defaults to `loadGoldPhase4Dataset()`).
 * @param {object} [args.options] reserved (e.g., `produceWorkspaceSnapshot`); unused here.
 * @returns {Promise<string[]>} the list of namespaces created.
 */
export async function seedThreeRepositoryFixture({ storage, dataset, options } = {}) {
  if (!storage) throw new Error('seedThreeRepositoryFixture: storage is required');
  const ds = dataset || (await _readDataset());
  await _seedNamespaces(storage);
  await _seedRecords(storage);
  await _seedAssertions(storage);
  return [...ds.allNamespaces];
}

/**
 * Tear down the full shared fixture and assert namespace-absence for every
 * fixture namespace. Throws if any namespace survives.
 *
 * The throw implements the unit-testing SKILL's "teardown failure is audit
 * failure; cleanup must not hide a primary evidence failure" rule
 * mechanically.
 *
 * @param {object} args
 * @param {object} args.storage PostgresStorageProvider (must expose `execute`, `query`).
 * @param {object} [args.dataset] optional dataset.
 * @returns {Promise<void>}
 */
export async function tearDownThreeRepositoryFixture({ storage, dataset } = {}) {
  if (!storage) throw new Error('tearDownThreeRepositoryFixture: storage is required');
  const ds = dataset || (await _readDataset());
  const namespaces = ds.allNamespaces;
  await storage.execute('DELETE FROM assertion_evidence_refs WHERE namespace = ANY($1) OR source_namespace = ANY($1) OR target_namespace = ANY($1)', [namespaces]).catch(() => undefined);
  await storage.execute('DELETE FROM relationship_assertions WHERE namespace = ANY($1) OR source_namespace = ANY($1) OR target_namespace = ANY($1)', [namespaces]);
  await storage.execute('DELETE FROM record_versions WHERE namespace = ANY($1)', [namespaces]);
  await storage.execute('DELETE FROM logical_records WHERE namespace = ANY($1)', [namespaces]);
  await storage.execute('DELETE FROM namespaces WHERE name = ANY($1)', [namespaces]);
  const remaining = await storage.query(
    ds.teardown.absenceQuery,
    [namespaces],
  );
  const count = Number(remaining[0]?.count ?? 0);
  if (count > 0) {
    throw new Error(
      `tearDownThreeRepositoryFixture: ${count} fixture namespace(s) still present after teardown: ${JSON.stringify(namespaces)}`,
    );
  }
}

/**
 * Produce a dirty per-repository snapshot entry for the workspace-snapshot
 * composition path (F5/F6). Currently a no-op stub returning a
 * `dirty: true` payload; the actual GitWorktreeCaptureProvider invocation
 * is owned by the P4-05 workspace-snapshot composition path, not by this
 * helper (per the test plan's explicit non-goal: this step does not
 * implement the final phase-gate aggregate audit or the workspace-snapshot
 * composition logic itself).
 *
 * @param {object} args
 * @param {string} args.gitRoot path to a temporary Git repo.
 * @param {boolean} [args.dirty=true] whether to declare the snapshot dirty.
 * @returns {Promise<object>} a snapshot descriptor object.
 */
export async function seedDirtyRepository({ gitRoot, dirty = true } = {}) {
  return {
    provider: 'stub',
    gitRoot: gitRoot || null,
    dirty,
    capturedAt: new Date().toISOString(),
    note: 'stub snapshot descriptor; real GitWorktreeCaptureProvider lives in P4-05.',
  };
}

/**
 * Convenience: reset fixtures for tests that need a clean state without
 * the throw-on-failure absence check. Mirrors the
 * `resetFixtures()` pattern used by the existing per-row integration
 * tests; the throw-on-failure version is `tearDownThreeRepositoryFixture`.
 * @param {object} args
 * @param {object} args.storage PostgresStorageProvider.
 * @returns {Promise<void>}
 */
export async function resetThreeRepositoryFixture({ storage } = {}) {
  if (!storage) throw new Error('resetThreeRepositoryFixture: storage is required');
  const namespaces = await listFixtureNamespaces();
  await storage.execute('DELETE FROM assertion_evidence_refs WHERE namespace = ANY($1) OR source_namespace = ANY($1) OR target_namespace = ANY($1)', [namespaces]).catch(() => undefined);
  await storage.execute('DELETE FROM relationship_assertions WHERE namespace = ANY($1) OR source_namespace = ANY($1) OR target_namespace = ANY($1)', [namespaces]);
  await storage.execute('DELETE FROM record_versions WHERE namespace = ANY($1)', [namespaces]);
  await storage.execute('DELETE FROM logical_records WHERE namespace = ANY($1)', [namespaces]);
  await storage.execute('DELETE FROM namespaces WHERE name = ANY($1)', [namespaces]);
}

export const __datasetUrl = DATASET_URL;
export const __datasetPath = fileURLToPath(DATASET_URL);