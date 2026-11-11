import pg from 'pg';

/**
 * Fixture-owned administrative cleanup for a temporary module installation.
 *
 * The public CLI intentionally has no module-uninstall command. Audit fixtures may
 * transition their own temporary installation out of the executable runtime before
 * invoking the normal fresh-process namespace teardown. This preserves the trusted
 * source/reload contract while preventing teardown from requiring a source tree that
 * the fixture is about to remove.
 */
export async function disablePersistedModule(namespace, moduleId, database) {
  if (!database || typeof database.host !== 'string' || !Number.isInteger(Number(database.port))) {
    throw new Error('disablePersistedModule requires explicit database configuration.');
  }
  const pool = new pg.Pool({
    host: database.host,
    port: Number(database.port),
    database: database.database,
    user: database.user,
    password: database.password,
    ssl: database.ssl,
  });
  try {
    const result = await pool.query(
      `UPDATE installed_modules
       SET status = 'disabled', updated_at = NOW()
       WHERE namespace = $1 AND module_id = $2 AND status = 'active'
       RETURNING module_id, status`,
      [namespace, moduleId],
    );
    return { changed: result.rowCount === 1, status: result.rows[0]?.status ?? 'absent' };
  } finally {
    await pool.end();
  }
}