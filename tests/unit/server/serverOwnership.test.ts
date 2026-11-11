import { describe, expect, it, vi } from 'vitest';
import { acquireVectorServerOwnership, VectorServerOwnershipError } from '../../../src/server/serverOwnership.js';
import type { VdbResolvedConfig } from '../../../src/core/config/configTypes.js';

const config: VdbResolvedConfig = {
  cwd: process.cwd(), resolvedAt: new Date(),
  database: { host: 'localhost', port: 5432, database: 'vector', user: 'vector', password: '' },
  embedding: { provider: 'local', model: 'test' }, logging: { level: 'error', format: 'text' },
  modules: { trustedLocalRoots: [], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [] },
};

function client(owned: boolean) {
  const queries: Array<{ text: string; values?: readonly unknown[] }> = [];
  return {
    queries,
    connect: vi.fn(async () => undefined),
    query: vi.fn(async (text: string, values?: readonly unknown[]) => { queries.push({ text, values }); return { rows: [{ owned }] }; }),
    end: vi.fn(async () => undefined),
    on: vi.fn(),
  };
}

describe('authoritative server ownership', () => {
  it('holds a dedicated session lock and releases it idempotently', async () => {
    const connection = client(true);
    const lease = await acquireVectorServerOwnership(config, { client: connection });
    expect(connection.connect).toHaveBeenCalledOnce();
    expect(connection.queries[0]?.text).toContain('pg_try_advisory_lock');
    await lease.close();
    await lease.close();
    expect(connection.queries[1]?.text).toContain('pg_advisory_unlock');
    expect(connection.end).toHaveBeenCalledOnce();
  });

  it('fails closed and sanitizes duplicate ownership', async () => {
    const connection = client(false);
    await expect(acquireVectorServerOwnership(config, { client: connection })).rejects.toBeInstanceOf(VectorServerOwnershipError);
    await expect(acquireVectorServerOwnership(config, { client: connection })).rejects.toMatchObject({ code: 'VECTOR_SERVER_ALREADY_OWNED' });
    expect(connection.queries[0]?.values).toEqual(['vector:authoritative-server:localhost:5432/vector']);
    expect(String((await Promise.resolve(new VectorServerOwnershipError())).message)).not.toContain('postgres');
  });
});