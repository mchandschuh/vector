import type { StorageProvider, StorageProviderTx } from '../contracts/StorageProvider.js';

/** Generic metadata coordinator; it never authors canonical relationship facts. */
export class ProjectionCoordinator {
  constructor(private readonly storage: Pick<StorageProvider, 'withTransaction'>) {}
  async markRebuilt(namespace: string, projectionName: string, updatedAt: string): Promise<string> {
    return this.storage.withTransaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`temporal-projection:${namespace}:${projectionName}`]);
      const rows = await tx.query<{ source_sequence: string }>('SELECT COALESCE(MAX(source_sequence), 0) AS source_sequence FROM relationship_lifecycle_events WHERE namespace = $1', [namespace]);
      const sourceSequence = String(rows[0]?.source_sequence ?? '0');
      await tx.execute("INSERT INTO projection_watermarks (namespace,projection_name,source_sequence,status,updated_at) VALUES ($1,$2,$3,'current',$4) ON CONFLICT (namespace,projection_name) DO UPDATE SET source_sequence=EXCLUDED.source_sequence,status=EXCLUDED.status,updated_at=EXCLUDED.updated_at", [namespace, projectionName, sourceSequence, updatedAt]);
      return sourceSequence;
    });
  }
  async markFailedInTransaction(tx: StorageProviderTx, namespace: string, projectionName: string, sourceSequence: string, updatedAt: string): Promise<void> { await tx.execute("INSERT INTO projection_watermarks (namespace,projection_name,source_sequence,status,updated_at) VALUES ($1,$2,$3,'failed',$4) ON CONFLICT (namespace,projection_name) DO UPDATE SET source_sequence=EXCLUDED.source_sequence,status=EXCLUDED.status,updated_at=EXCLUDED.updated_at", [namespace, projectionName, sourceSequence, updatedAt]); }
}
