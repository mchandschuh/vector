import pg from 'pg';
import type { VdbResolvedConfig } from '../core/config/configTypes.js';
import { getDatabaseUrl } from '../core/config/resolveConfig.js';

export const VECTOR_SERVER_ALREADY_OWNED = 'VECTOR_SERVER_ALREADY_OWNED';

export class VectorServerOwnershipError extends Error {
  readonly code = VECTOR_SERVER_ALREADY_OWNED;

  constructor() {
    super('Another authoritative Vector server already owns this database.');
    this.name = 'VectorServerOwnershipError';
  }
}

export interface OwnershipClient {
  connect(): Promise<unknown>;
  query<T = unknown>(text: string, values?: readonly unknown[]): Promise<{ rows: T[] }>;
  end(): Promise<void>;
  on?(event: 'error', listener: (error: Error) => void): void;
}

export interface VectorServerOwnershipOptions {
  readonly client?: OwnershipClient;
  readonly createClient?: (config: VdbResolvedConfig) => OwnershipClient;
  readonly identity?: string;
}

export interface VectorServerOwnershipLease {
  readonly identity: string;
  close(): Promise<void>;
}

function databaseIdentity(config: VdbResolvedConfig): string {
  return `${config.database.host}:${config.database.port}/${config.database.database}`;
}

function defaultClient(config: VdbResolvedConfig): OwnershipClient {
  return new pg.Client({ connectionString: getDatabaseUrl(config) });
}

/** Holds a session advisory lock on a connection that is never returned to a pool. */
export async function acquireVectorServerOwnership(
  config: VdbResolvedConfig,
  options: VectorServerOwnershipOptions = {},
): Promise<VectorServerOwnershipLease> {
  const identity = options.identity ?? databaseIdentity(config);
  const client = options.client ?? (options.createClient ?? defaultClient)(config);
  await client.connect();
  let closed = false;
  const release = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    await client.query('SELECT pg_advisory_unlock(hashtext($1))', [`vector:authoritative-server:${identity}`]).catch(() => undefined);
    await client.end();
  };
  try {
    client.on?.('error', () => { void release(); });
    const result = await client.query<{ owned: boolean }>(
      'SELECT pg_try_advisory_lock(hashtext($1)) AS owned',
      [`vector:authoritative-server:${identity}`],
    );
    if (result.rows[0]?.owned !== true) {
      await release();
      throw new VectorServerOwnershipError();
    }
    return { identity, close: release };
  } catch (error) {
    await release();
    if (error instanceof VectorServerOwnershipError) throw error;
    throw new Error('Unable to establish authoritative Vector server ownership.');
  }
}