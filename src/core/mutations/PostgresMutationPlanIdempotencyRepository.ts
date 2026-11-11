import type { StorageProviderTx } from '../contracts/StorageProvider.js';
import type { MutationPlanIdempotency, MutationPlanIdempotencyRepository, MutationPlanReceipt } from './contracts.js';

/** PostgreSQL implementation of the core-only durable mutation-plan retry receipt. */
export class PostgresMutationPlanIdempotencyRepository implements MutationPlanIdempotencyRepository {
  async findInTransaction(tx: StorageProviderTx, identity: MutationPlanIdempotency): Promise<{ readonly fingerprint: string; readonly receipt: MutationPlanReceipt } | null> {
    await this.lock(tx, identity);
    const rows = await tx.query<{ canonical_plan_fingerprint: string; receipt: MutationPlanReceipt }>(
      'SELECT canonical_plan_fingerprint, receipt FROM mutation_idempotency_keys WHERE namespace = $1 AND source_authority = $2 AND idempotency_key = $3',
      [identity.namespace, identity.sourceAuthority, identity.key],
    );
    return rows[0] ? Object.freeze({ fingerprint: rows[0].canonical_plan_fingerprint, receipt: rows[0].receipt }) : null;
  }

  async saveInTransaction(tx: StorageProviderTx, identity: MutationPlanIdempotency, fingerprint: string, receipt: MutationPlanReceipt): Promise<void> {
    await tx.execute(
      'INSERT INTO mutation_idempotency_keys (namespace, source_authority, idempotency_key, canonical_plan_fingerprint, receipt) VALUES ($1, $2, $3, $4, $5::jsonb)',
      [identity.namespace, identity.sourceAuthority, identity.key, fingerprint, JSON.stringify(receipt)],
    );
  }

  private async lock(tx: StorageProviderTx, identity: MutationPlanIdempotency): Promise<void> {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`mutation-plan:${identity.namespace}:${identity.sourceAuthority}:${identity.key}`]);
  }
}