import { spawn, spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditDatabaseArgs, auditDatabaseEnvironment } from '../auditConfiguration.js';
import { prepareTestDatabase } from '../testDatabaseBootstrap.js';
import { startManagedEmbeddingStub } from './support/managed_embedding_stub.mjs';
import { startManagedPostgres } from './support/managed_postgres.mjs';
import { startManagedVectorServer } from './support/managed_vector_server.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const VITEST = join(ROOT, 'node_modules', 'vitest', 'vitest.mjs');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const CLI = join(ROOT, 'src', 'cli', 'main.ts');

function runChild(command, args, env) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: ROOT, env, stdio: 'inherit' });
    child.once('error', () => resolve(1));
    child.once('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0)));
  });
}

function runHttpSmoke(endpoint, baseEnvironment) {
  const clientEnvironment = { ...baseEnvironment };
  for (const name of ['VDB_DB_HOST', 'VDB_DB_PORT', 'VDB_DB_NAME', 'VDB_DB_USER', 'VDB_DB_PASSWORD', 'VDB_DB_SSL']) delete clientEnvironment[name];
  const result = spawnSync(TSX, [CLI, 'doctor', '--json'], { cwd: ROOT, encoding: 'utf8', env: { ...clientEnvironment, VECTOR_SERVER_ENDPOINT: endpoint } });
  if (result.status !== 0) throw new Error(`Managed HTTP CLI smoke failed: ${result.stderr || result.stdout}`);
}

const postgres = await startManagedPostgres();
let embedding;
let server;
let exitCode = 1;
let cleaned = false;
const cleanup = () => {
  if (cleaned) return;
  cleaned = true;
  server?.stop();
  embedding?.stop();
  postgres.cleanup();
};
process.once('SIGINT', () => { cleanup(); process.exit(130); });
process.once('SIGTERM', () => { cleanup(); process.exit(143); });
try {
  embedding = await startManagedEmbeddingStub();
  const databaseArgs = auditDatabaseArgs(postgres.database);
  const prepared = prepareTestDatabase({ database: postgres.database, cliArgs: databaseArgs });
  if (!prepared.ok) throw new Error(`Managed test database preparation failed: ${prepared.reason}`);

  server = await startManagedVectorServer({ database: postgres.database, env: embedding.env });
  const { VDB_EMBEDDING_SUPERVISOR_ENABLED: _serverOnlySupervisorFlag, ...embeddingTestEnvironment } = embedding.env;
  const testEnvironment = auditDatabaseEnvironment(postgres.database, {
    ...process.env,
    ...embeddingTestEnvironment,
    VECTOR_SERVER_ENDPOINT: server.publicEndpoint,
    VECTOR_CONTROL_ENDPOINT: server.controlEndpoint,
  });
  runHttpSmoke(server.publicEndpoint, testEnvironment);
  exitCode = await runChild(process.execPath, [VITEST, 'run', ...process.argv.slice(2)], testEnvironment);
} finally {
  cleanup();
}
process.exitCode = exitCode;