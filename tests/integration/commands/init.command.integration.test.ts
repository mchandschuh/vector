/**
 * Integration test for the `init` command against a real PostgreSQL instance.
 *
 * Runs the post-migration bootstrap command end-to-end through the context
 * factory (real PostgresStorageProvider), exercising core bootstrap and health.
 *
 * Requires a running PostgreSQL instance. Set SKIP_INTEGRATION_TESTS=1 to skip.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { initCommand } from '../../../src/commands/init.command.js';
import { createContext } from '../../../src/core/cli/ContextFactory.js';
import type { VdbResolvedConfig } from '../../../src/core/config/configTypes.js';

const skipIntegration = process.env.SKIP_INTEGRATION_TESTS === '1';

const config: VdbResolvedConfig = {
  database: {
    host: process.env.VDB_DB_HOST || 'localhost',
    port: parseInt(process.env.VDB_DB_PORT || '5432', 10),
    database: process.env.VDB_DB_NAME || 'vdb_test',
    user: process.env.VDB_DB_USER || 'postgres',
    password: process.env.VDB_DB_PASSWORD || '',
    ssl: process.env.VDB_DB_SSL === 'true',
  },
  embedding: {
    provider: 'openrouter',
    model: 'openai/text-embedding-3-small',
    dimensions: 1536,
  },
  logging: { level: 'info', format: 'text' },
  resolvedAt: new Date(),
  cwd: process.cwd(),
};

(skipIntegration ? describe.skip : describe)('init command integration', () => {
  const built = createContext({ config });

  beforeAll(async () => {
    // Ensure default namespace exists for migrations (migration 003 inserts built-in schemas)
    await built.context.storage.execute(
      `INSERT INTO namespaces (name, description) VALUES ('default', 'Default namespace') ON CONFLICT (name) DO NOTHING`
    );
  });

  afterAll(async () => {
    await built.close();
  });

  it('installs post-migration bootstrap definitions and reports a healthy database', async () => {
    const input = initCommand.parse({ reset: false }, built.context);
    const result = await initCommand.run(input, built.context);

    expect(result.database).toBe(config.database.database);
    expect(result.dryRun).toBe(false);
    expect(result.health).toHaveProperty('tables');
    expect(result.health.tables.namespaces).toBe(true);
    expect(result.health.tables.logical_records).toBe(true);
    expect(result.health.tables.record_versions).toBe(true);
    expect(result.health.tables.relationships).toBe(true);
  }, 30_000);

  it('reports health without mutating in dry-run mode', async () => {
    const dryBuilt = createContext({ config, dryRun: true });
    try {
      const input = initCommand.parse({ reset: false }, dryBuilt.context);
      const result = await initCommand.run(input, dryBuilt.context);
      expect(result.dryRun).toBe(true);
      expect(result.health).toHaveProperty('ok');
    } finally {
      await dryBuilt.close();
    }
  }, 30_000);
});
