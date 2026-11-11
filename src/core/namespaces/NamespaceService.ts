import { VdbErrorCode } from '../contracts/ErrorMapper.js';
import type { StorageProvider } from '../contracts/StorageProvider.js';

export interface Namespace {
  name: string;
  description?: string;
  createdAt: string;
}

export class NamespaceNotFoundError extends Error {
  readonly code = VdbErrorCode.NAMESPACE_NOT_FOUND;
  readonly details: { namespace: string };

  constructor(readonly namespace: string) {
    super(`Namespace '${namespace}' does not exist`);
    this.name = 'NamespaceNotFoundError';
    this.details = { namespace };
  }
}

export class NamespaceNotEmptyError extends Error {
  readonly code = VdbErrorCode.VALIDATION_FAILED;
  readonly details: {
    namespace: string;
    blockers: {
      logicalRecords: number;
      relationships: number;
      temporalSegments: number;
      lifecycleEvents: number;
      unfinishedProjectionWork: number;
      openBackfillRepairs: number;
    };
    repairHint: string;
  };
  constructor(readonly namespace: string, blockers: {
    logicalRecords: number;
    relationships: number;
    temporalSegments: number;
    lifecycleEvents: number;
    unfinishedProjectionWork: number;
    openBackfillRepairs: number;
  }) {
    super(`Namespace '${namespace}' contains data; re-run with --force to permanently delete it`);
    this.name = 'NamespaceNotEmptyError';
    this.details = {
      namespace,
      blockers,
      repairHint: 'Retain the namespace or resolve temporal retention blockers before using --force.',
    };
  }
}

/** The built-in fallback-schema namespace is core-owned and immutable. */
export class ProtectedNamespaceError extends Error {
  readonly code = VdbErrorCode.VALIDATION_FAILED;
  readonly details: { namespace: string; protected: true };

  constructor(readonly namespace: string) {
    super("The built-in 'default' namespace cannot be deleted");
    this.name = 'ProtectedNamespaceError';
    this.details = { namespace, protected: true };
  }
}

interface NamespaceRow {
  name: string;
  description: string | null;
  created_at: string | Date;
}

const NAMESPACE_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const MAX_NAMESPACE_NAME_LENGTH = 128;

function toNamespace(row: NamespaceRow): Namespace {
  return {
    name: row.name,
    description: row.description ?? undefined,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
  };
}

/**
 * Provides CRUD reads and idempotent creation for namespace rows.
 */
export class NamespaceService {
  constructor(private readonly storage: StorageProvider) {}

  async create(name: string, description?: string): Promise<Namespace> {
    const normalizedName = this.normalizeName(name);
    const normalizedDescription = description?.trim() || null;

    await this.storage.execute(
      `INSERT INTO namespaces (name, description)
       VALUES ($1, $2)
       ON CONFLICT (name) DO NOTHING`,
      [normalizedName, normalizedDescription]
    );

    const namespace = await this.get(normalizedName);
    if (!namespace) {
      throw new Error(`Namespace '${normalizedName}' could not be created`);
    }
    return namespace;
  }

  async get(name: string): Promise<Namespace | null> {
    const normalizedName = this.normalizeName(name);
    const rows = await this.storage.query<NamespaceRow>(
      `SELECT name, description, created_at
       FROM namespaces
       WHERE name = $1`,
      [normalizedName]
    );
    return rows[0] ? toNamespace(rows[0]) : null;
  }

  async list(): Promise<Namespace[]> {
    const rows = await this.storage.query<NamespaceRow>(
      `SELECT name, description, created_at
       FROM namespaces
       ORDER BY name`
    );
    return rows.map(toNamespace);
  }

  async exists(name: string): Promise<boolean> {
    return (await this.get(name)) !== null;
  }

  async require(name: string): Promise<string> {
    const normalizedName = this.normalizeName(name);
    if (!(await this.exists(normalizedName))) {
      throw new NamespaceNotFoundError(normalizedName);
    }
    return normalizedName;
  }

  /** Permanently delete a non-default namespace and all namespace-scoped data. */
  async delete(name: string, force = false): Promise<void> {
    const normalizedName = this.normalizeName(name);
    if (normalizedName === 'default') {
      throw new ProtectedNamespaceError(normalizedName);
    }
    await this.storage.withTransaction(async (tx) => {
      // Lock the namespace row so deletion has a single, atomic decision point.
      const namespaces = await tx.query<{ name: string }>('SELECT name FROM namespaces WHERE name = $1 FOR UPDATE', [normalizedName]);
      if (namespaces.length === 0) throw new NamespaceNotFoundError(normalizedName);
      const [contents] = await tx.query<{
        logical_records: number;
        relationships: number;
        temporal_segments: number;
        lifecycle_events: number;
        unfinished_projection_work: number;
        open_backfill_repairs: number;
      }>(
        `SELECT
           (SELECT COUNT(*)::int FROM logical_records WHERE namespace = $1) AS logical_records,
           (SELECT COUNT(*)::int FROM relationships WHERE namespace = $1) AS relationships,
           (SELECT COUNT(*)::int FROM temporal_relationship_segments WHERE namespace = $1) AS temporal_segments,
           (SELECT COUNT(*)::int FROM relationship_lifecycle_events WHERE namespace = $1) AS lifecycle_events,
           (SELECT COUNT(*)::int FROM projection_work WHERE namespace = $1 AND status IN ('pending', 'running', 'failed')) AS unfinished_projection_work,
           (SELECT COUNT(*)::int FROM temporal_backfill_repairs WHERE namespace = $1 AND resolved_at IS NULL) AS open_backfill_repairs`,
        [normalizedName]
      );
      const blockers = {
        logicalRecords: contents?.logical_records ?? 0,
        relationships: contents?.relationships ?? 0,
        temporalSegments: contents?.temporal_segments ?? 0,
        lifecycleEvents: contents?.lifecycle_events ?? 0,
        unfinishedProjectionWork: contents?.unfinished_projection_work ?? 0,
        openBackfillRepairs: contents?.open_backfill_repairs ?? 0,
      };
      const blocked = Object.values(blockers).some((count) => count > 0);
      if (blocked && !force) throw new NamespaceNotEmptyError(normalizedName, blockers);
      if (force) {
        // A scoped, transaction-local escape hatch for intentional fixture/namespace
        // destruction. Normal temporal history remains append-only.
        await tx.execute("SELECT set_config('vector.allow_temporal_purge', 'on', true)");
        for (const table of [
          'temporal_relationship_projection_rows',
          'projection_work',
          'projection_watermarks',
          'relationship_lifecycle_events',
          'temporal_backfill_repairs',
          'mutation_idempotency_keys',
        ]) await tx.execute(`DELETE FROM ${table} WHERE namespace = $1`, [normalizedName]);
        await tx.execute(
          'DELETE FROM record_version_temporal_revisions WHERE record_id IN (SELECT record_id FROM record_versions WHERE namespace = $1)',
          [normalizedName],
        );
        await tx.execute(
          'DELETE FROM temporal_relationship_revisions WHERE segment_id IN (SELECT segment_id FROM temporal_relationship_segments WHERE namespace = $1)',
          [normalizedName],
        );
        // Asserted temporal segments carry a foreign key to relationship_assertions, so the
        // segment row (and its revisions above) must be removed before the owning assertion.
        await tx.execute('DELETE FROM temporal_relationship_segments WHERE namespace = $1', [normalizedName]);
        await tx.execute('DELETE FROM relationship_assertions WHERE namespace = $1', [normalizedName]);
      }
      await tx.execute('DELETE FROM namespaces WHERE name = $1', [normalizedName]);
    });
  }

  private normalizeName(name: string): string {
    const normalizedName = name.trim();
    if (
      !normalizedName ||
      normalizedName.length > MAX_NAMESPACE_NAME_LENGTH ||
      !NAMESPACE_NAME_PATTERN.test(normalizedName)
    ) {
      throw new Error(
        'Namespace name must be 1-128 characters and contain only letters, numbers, hyphens, and underscores'
      );
    }
    return normalizedName;
  }
}