import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { auditDatabaseArgs, validateAuditDatabase } from '../../auditConfiguration.js';
import { prepareTestDatabase } from '../../testDatabaseBootstrap.js';

/** Every database this helper creates, and the only databases it will drop, carry this prefix. */
export const ISOLATED_AUDIT_DATABASE_PREFIX = 'vdb_audit_iso_';
const IDENTIFIER = /^[a-z_][a-z0-9_]*$/;

function connectionString(database, name) {
  const user = encodeURIComponent(database.user);
  const password = encodeURIComponent(database.password);
  return `postgresql://${user}:${password}@${database.host}:${database.port}/${encodeURIComponent(name)}${database.ssl ? '?sslmode=require' : ''}`;
}

async function withClient(database, name, operation) {
  const client = new pg.Client({ connectionString: connectionString(database, name) });
  await client.connect();
  try { return await operation(client); } finally { await client.end(); }
}

/**
 * Create a separate, prepared database on the same PostgreSQL server as the audit database.
 *
 * Audits that must start their own authoritative Vector server (custom command paths, module
 * trust roots, an embedding provider, or restart/singleton lifecycle) cannot share the
 * aggregate's database: server ownership is a per-database advisory lock. A separate database
 * gives the audit its own server identity without competing with the aggregate server.
 */
export async function createIsolatedAuditDatabase(baseDatabase, { label = 'audit', prepare = true } = {}) {
  validateAuditDatabase(baseDatabase);
  const safeLabel = label.toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 24);
  const name = `${ISOLATED_AUDIT_DATABASE_PREFIX}${safeLabel}_${randomBytes(5).toString('hex')}`;
  if (!IDENTIFIER.test(name) || name.length > 63) throw new Error(`Invalid isolated audit database name '${name}'.`);
  if (!IDENTIFIER.test(baseDatabase.user)) throw new Error('The audit database user must be a lowercase PostgreSQL identifier.');
  await withClient(baseDatabase, baseDatabase.database, (client) => client.query(`CREATE DATABASE "${name}" OWNER "${baseDatabase.user}"`));
  const database = { ...baseDatabase, database: name };
  let dropped = false;
  const drop = async () => {
    if (dropped) return;
    dropped = true;
    if (!name.startsWith(ISOLATED_AUDIT_DATABASE_PREFIX)) throw new Error(`Refusing to drop non-isolated database '${name}'.`);
    await withClient(baseDatabase, baseDatabase.database, (client) => client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`));
  };
  try {
    await withClient(baseDatabase, name, async (client) => {
      await client.query('CREATE EXTENSION IF NOT EXISTS vector');
      await client.query('CREATE EXTENSION IF NOT EXISTS age');
    });
    if (prepare) {
      const result = prepareTestDatabase({ database, cliArgs: auditDatabaseArgs(database) });
      if (!result.ok) throw new Error(`Could not prepare isolated audit database '${name}': ${result.reason}`);
    }
  } catch (error) {
    await drop().catch(() => undefined);
    throw error;
  }
  return {
    database,
    args: auditDatabaseArgs(database),
    url: connectionString(database, name),
    drop,
    async exists() {
      return withClient(baseDatabase, baseDatabase.database, async (client) => (await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name])).rowCount === 1);
    },
  };
}
