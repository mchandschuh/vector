import { createServer } from 'node:net';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const INITDB = join(ROOT, 'docker', 'postgres', 'initdb');
const IMAGE = 'vector-postgres:pg17-age-1.6.0-pgvector-0.8.2';

/**
 * Settings of the disposable test container. They are not read from .env: the container exists for one
 * run, listens on loopback only, and must also start in a clean checkout or a linked worktree.
 */
function testBootstrap() {
  return {
    VDB_POSTGRES_USER: 'vdb',
    VDB_POSTGRES_PASSWORD: randomUUID(),
    VDB_POSTGRES_DATABASE: 'vdb',
    VDB_TEST_DATABASE: 'vdb_test',
  };
}

function availablePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => resolve(typeof address === 'object' && address ? address.port : 0));
    });
  });
}

function runDocker(args, options = {}) {
  return spawnSync('docker', args, { cwd: ROOT, encoding: 'utf8', ...options });
}

function waitForPostgres(container, user, database) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const result = runDocker(['exec', container, 'pg_isready', '-U', user, '-d', database]);
    if (result.status === 0) return;
    spawnSync('sleep', ['1']);
  }
  throw new Error('Managed PostgreSQL container did not become ready.');
}

/** Start a fresh PostgreSQL fixture for one test process. */
export async function startManagedPostgres() {
  const bootstrap = testBootstrap();
  const port = await availablePort();
  const suffix = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const container = `vector-test-postgres-${suffix}`;
  const dataDir = mkdtempSync(join(tmpdir(), `${container}-data-`));
  let started = false;
  const cleanup = () => {
    runDocker(['rm', '-f', container], { stdio: 'ignore' });
    const dataName = dataDir.slice(dataDir.lastIndexOf('/') + 1);
    runDocker(['run', '--rm', '--user', '0:0', '--volume', '/tmp:/host-tmp', 'alpine:3.20', 'sh', '-c', `rm -rf /host-tmp/${dataName}`], { stdio: 'ignore' });
    try { rmSync(dataDir, { recursive: true, force: true }); } catch { /* root-owned cleanup above is authoritative */ }
  };
  try {
    const result = runDocker([
      'run', '--detach', '--rm', '--name', container,
      '--publish', `127.0.0.1:${port}:5432`,
      '--volume', `${dataDir}:/var/lib/postgresql/data`,
      '--volume', `${INITDB}:/docker-entrypoint-initdb.d:ro`,
      '--env', `POSTGRES_USER=${bootstrap.VDB_POSTGRES_USER}`,
      '--env', `POSTGRES_PASSWORD=${bootstrap.VDB_POSTGRES_PASSWORD}`,
      '--env', `POSTGRES_DB=${bootstrap.VDB_POSTGRES_DATABASE}`,
      '--env', `VDB_TEST_DATABASE=${bootstrap.VDB_TEST_DATABASE}`,
      IMAGE,
    ]);
    if (result.status !== 0) throw new Error('Could not start managed PostgreSQL container.');
    started = true;
    waitForPostgres(container, bootstrap.VDB_POSTGRES_USER, bootstrap.VDB_POSTGRES_DATABASE);
    return {
      container,
      dataDir,
      database: {
        host: '127.0.0.1',
        port,
        database: bootstrap.VDB_TEST_DATABASE,
        user: bootstrap.VDB_POSTGRES_USER,
        password: bootstrap.VDB_POSTGRES_PASSWORD,
        ssl: false,
      },
      cleanup,
    };
  } catch (error) {
    if (started) cleanup();
    else rmSync(dataDir, { recursive: true, force: true });
    throw error;
  }
}