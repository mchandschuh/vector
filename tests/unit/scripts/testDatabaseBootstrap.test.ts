import { describe, expect, it, vi } from 'vitest';
import { bootstrapPreflight, preflightAggregateAudits, testDatabaseEnvironment } from '../../../scripts/testDatabaseBootstrap.js';

const database = { host: 'localhost', port: 5432, database: 'vdb_test', user: 'vdb', password: 'secret', ssl: false };

describe('aggregate audit test-database bootstrap', () => {
  it('maps aggregate audits to the dedicated test database without exposing credential values', () => {
    expect(testDatabaseEnvironment(database)).toMatchObject({ database: 'vdb_test', environment: { PATH: process.env.PATH } });
  });

  it('fails closed when dedicated test database credentials are unavailable', () => {
    expect(testDatabaseEnvironment(undefined)).toEqual({ error: 'Database option \'host\' is required and must be non-empty.' });
  });

  it('recognizes a ready post-migration default namespace from doctor output', () => {
    expect(bootstrapPreflight({ status: 0, stdout: JSON.stringify({ ok: true, checks: { namespace: { status: 'ok' } } }) })).toEqual({ ready: true });
  });

  it('rejects an unbootstrapped database and prints only the explicit preparation remediation', () => {
    const spawn = vi.fn().mockReturnValue({ status: 1, stdout: JSON.stringify({ ok: false, checks: { namespace: { status: 'error', message: "Namespace 'default' does not exist." } } }) });
    expect(preflightAggregateAudits({ database, spawn })).toEqual({ ready: false, database: 'vdb_test', reason: "Namespace 'default' does not exist.", remediation: 'npm run prepare:test-db' });
    expect(spawn).toHaveBeenCalledOnce();
  });
});