import { describe, expect, it, vi } from 'vitest';

import { resolveIntegrationDatabaseConfig } from '../integration/testDatabaseConfig.js';

describe('resolveIntegrationDatabaseConfig', () => {
  it('prefers explicit VDB_DB_* values over Docker Compose fallbacks', () => {
    const config = resolveIntegrationDatabaseConfig({
      VDB_DB_HOST: 'db-host',
      VDB_DB_PORT: '55432',
      VDB_DB_NAME: 'db-name',
      VDB_DB_USER: 'db-user',
      VDB_DB_PASSWORD: 'db-password',
      VDB_DB_SSL: 'true',
      VDB_POSTGRES_PORT: '5432',
      VDB_TEST_DATABASE: 'vdb_test',
      VDB_POSTGRES_USER: 'vdb',
      VDB_POSTGRES_PASSWORD: 'compose-password',
    }, vi.fn());

    expect(config.database).toEqual({
      host: 'db-host',
      port: 55432,
      database: 'db-name',
      user: 'db-user',
      password: 'db-password',
      ssl: true,
    });
  });

  it('accepts the Docker Compose variable names without manual shell translation', () => {
    const config = resolveIntegrationDatabaseConfig({
      VDB_POSTGRES_PORT: '5432',
      VDB_TEST_DATABASE: 'vdb_test',
      VDB_POSTGRES_USER: 'vdb',
      VDB_POSTGRES_PASSWORD: 'compose-password',
    }, vi.fn());

    expect(config.database).toEqual({
      host: '127.0.0.1',
      port: 5432,
      database: 'vdb_test',
      user: 'vdb',
      password: 'compose-password',
      ssl: false,
    });
  });

  it('uses the test database default instead of the Docker application database default', () => {
    const config = resolveIntegrationDatabaseConfig({
      VDB_POSTGRES_DATABASE: 'vdb',
      VDB_POSTGRES_USER: 'vdb',
      VDB_POSTGRES_PASSWORD: 'compose-password',
    }, vi.fn());

    expect(config.database.database).toBe('vdb_test');
  });

  it('fails closed when no password is configured', () => {
    expect(() => resolveIntegrationDatabaseConfig({}, vi.fn())).toThrow(
      'Missing PostgreSQL password; set VDB_DB_PASSWORD or VDB_POSTGRES_PASSWORD',
    );
  });

  it('writes opt-in diagnostics without including the password', () => {
    const writeDiagnostic = vi.fn();
    resolveIntegrationDatabaseConfig({
      VDB_POSTGRES_USER: 'vdb',
      VDB_POSTGRES_PASSWORD: 'super-secret-test-password',
      VDB_DB_DIAGNOSTICS: '1',
    }, writeDiagnostic);

    expect(writeDiagnostic).toHaveBeenCalledTimes(1);
    const diagnostic = writeDiagnostic.mock.calls[0][0];
    expect(diagnostic).toContain('passwordConfigured');
    expect(diagnostic).toContain('passwordType');
    expect(diagnostic).not.toContain('super-secret-test-password');
    expect(diagnostic).not.toContain('postgresql://');
  });
});