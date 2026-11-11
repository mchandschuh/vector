import { describe, expect, it } from 'vitest';
import { auditDatabaseArgs, parseAuditDatabaseArgs, redactedAuditDatabase } from '../../../scripts/auditConfiguration.js';

const database = { host: '127.0.0.1', port: 35432, database: 'audit_db', user: 'audit', password: 'secret', ssl: false };

describe('aggregate audit database configuration', () => {
  it('round-trips the complete explicit CLI contract', () => {
    expect(parseAuditDatabaseArgs(auditDatabaseArgs(database))).toEqual(database);
  });

  it('requires every connection value and an explicit SSL mode', () => {
    expect(() => parseAuditDatabaseArgs([])).toThrow(/--db-ssl/);
    expect(() => parseAuditDatabaseArgs(['--db-host', '127.0.0.1', '--db-port', '5432', '--db-name', 'audit', '--db-user', 'user', '--no-db-ssl'])).toThrow(/password/);
    expect(() => parseAuditDatabaseArgs([...auditDatabaseArgs(database), '--db-port', '5433'])).toThrow(/only once/);
  });

  it('redacts passwords for operator-facing diagnostics', () => {
    expect(redactedAuditDatabase(database)).toEqual({ ...database, password: '[redacted]' });
    expect(JSON.stringify(redactedAuditDatabase(database))).not.toContain(database.password);
  });
});