import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const STUB = join(ROOT, 'scripts', 'test', 'support', 'embedding_stub_server.js');
const INITIAL_STATE = { requestCount: 0, retryNext: 0, failNext: 0, retryResponses: 0, failureResponses: 0, successResponses: 0, inputs: [] };

function readState(path) { return JSON.parse(readFileSync(path, 'utf8')); }
function writeState(path, state) { writeFileSync(path, JSON.stringify(state)); }

export async function startManagedEmbeddingStub() {
  const directory = mkdtempSync(join(tmpdir(), 'vector-managed-embedding-'));
  const stateFile = join(directory, 'state.json');
  const apiKey = `managed-test-${process.pid}-${Date.now()}`;
  writeState(stateFile, INITIAL_STATE);
  const child = spawn(process.execPath, [STUB, stateFile, apiKey], { cwd: ROOT, stdio: 'ignore' });
  let state;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    state = readState(stateFile);
    if (state.port) break;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  if (!state?.port) {
    child.kill('SIGTERM');
    rmSync(directory, { recursive: true, force: true });
    throw new Error('Managed embedding stub failed to start.');
  }
  let stopped = false;
  return {
    stateFile,
    env: {
      VDB_EMBEDDING_PROVIDER: 'openrouter',
      VDB_EMBEDDING_MODEL: 'managed-test-model',
      VDB_EMBEDDING_API_KEY: apiKey,
      VDB_EMBEDDING_BASE_URL: `http://127.0.0.1:${state.port}`,
      VDB_EMBEDDING_DIMENSIONS: '1536',
      VDB_EMBEDDING_SUPERVISOR_ENABLED: 'false',
      VDB_TEST_EMBEDDING_STATE_FILE: stateFile,
    },
    reset() { writeState(stateFile, { ...INITIAL_STATE }); },
    state() { return readState(stateFile); },
    stop() {
      if (stopped) return;
      stopped = true;
      child.kill('SIGTERM');
      rmSync(directory, { recursive: true, force: true });
    },
  };
}