import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const SERVER = join(ROOT, 'src', 'server', 'main.ts');
let nextPort = 0;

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

async function allocatePortPair() {
  const publicPort = await availablePort();
  const controlPort = await availablePort();
  return { publicPort, controlPort };
}

function databaseEnvironment(database) {
  return {
    VDB_DB_HOST: String(database.host),
    VDB_DB_PORT: String(database.port),
    VDB_DB_NAME: String(database.database),
    VDB_DB_USER: String(database.user),
    VDB_DB_PASSWORD: String(database.password),
    VDB_DB_SSL: String(Boolean(database.ssl)),
  };
}

async function waitFor(url, child, output = () => '') {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (child.exitCode !== null) {
      throw Object.assign(new Error(`Managed Vector server exited before ${url} became ready.`), { code: 'MANAGED_VECTOR_SERVER_EXITED', exitCode: child.exitCode, output: output() });
    }
    const result = spawnSync('curl', ['--silent', '--show-error', '--fail', '--max-time', '1', url], { encoding: 'utf8' });
    if (result.status === 0) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  child.kill('SIGTERM');
  throw new Error(`Managed Vector server did not become ready at ${url}.`);
}

/**
 * Start one managed Vector runtime for an operator audit and route CLI children through it.
 *
 * By default an aggregate-owned server (VECTOR_SERVER_ENDPOINT and VECTOR_CONTROL_ENDPOINT) is
 * reused. `dedicated: true` always starts a separate server; the caller must then give it a
 * database that no other authoritative server owns. `captureOutput: true` keeps the server's
 * stdout/stderr for `output()` and for the error thrown when the server exits before it is ready.
 */
export async function startManagedVectorServer({ cwd = ROOT, database, env = {}, dedicated = false, captureOutput = false }) {
  const existingPublicEndpoint = process.env.VECTOR_SERVER_ENDPOINT;
  const existingControlEndpoint = process.env.VECTOR_CONTROL_ENDPOINT;
  if (!dedicated && existingPublicEndpoint && existingControlEndpoint) {
    const existingChild = { exitCode: null };
    await waitFor(`${existingPublicEndpoint}/healthz`, existingChild);
    await waitFor(`${existingControlEndpoint}/healthz`, existingChild);
    return {
      publicEndpoint: existingPublicEndpoint,
      controlEndpoint: existingControlEndpoint,
      stop() {},
      output() { return ''; },
    };
  }
  const { publicPort, controlPort } = await allocatePortPair();
  const publicEndpoint = `http://127.0.0.1:${publicPort}`;
  const controlEndpoint = `http://127.0.0.1:${controlPort}`;
  const previous = {
    VECTOR_SERVER_ENDPOINT: process.env.VECTOR_SERVER_ENDPOINT,
    VECTOR_CONTROL_ENDPOINT: process.env.VECTOR_CONTROL_ENDPOINT,
  };
  const child = spawn(TSX, [SERVER], {
    cwd,
    env: {
      ...process.env,
      ...databaseEnvironment(database),
      ...env,
      VDB_HTTP_HOST: '127.0.0.1',
      VDB_HTTP_PORT: String(publicPort),
      VDB_CONTROL_HOST: '127.0.0.1',
      VDB_CONTROL_PORT: String(controlPort),
    },
    stdio: ['ignore', captureOutput ? 'pipe' : 'ignore', captureOutput ? 'pipe' : 'ignore'],
    detached: true,
  });
  let captured = '';
  if (captureOutput) {
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => { captured += chunk; });
    child.stderr.on('data', (chunk) => { captured += chunk; });
  }
  const exited = new Promise((resolve) => child.once('exit', resolve));
  const output = () => captured;
  try {
    await waitFor(`${publicEndpoint}/healthz`, child, output);
    await waitFor(`${controlEndpoint}/healthz`, child, output);
  } catch (error) {
    // Let piped output drain so the caller sees the server's own startup diagnostic.
    if (child.exitCode !== null) await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 500))]);
    if (error && typeof error === 'object' && 'output' in error) error.output = output();
    throw error;
  }
  process.env.VECTOR_SERVER_ENDPOINT = publicEndpoint;
  process.env.VECTOR_CONTROL_ENDPOINT = controlEndpoint;
  let stopped = false;
  return {
    publicEndpoint,
    controlEndpoint,
    stop() {
      if (stopped) return;
      stopped = true;
      if (child.exitCode === null) {
        try { process.kill(-child.pid, 'SIGTERM'); } catch { child.kill('SIGTERM'); }
      }
      if (previous.VECTOR_SERVER_ENDPOINT === undefined) delete process.env.VECTOR_SERVER_ENDPOINT;
      else process.env.VECTOR_SERVER_ENDPOINT = previous.VECTOR_SERVER_ENDPOINT;
      if (previous.VECTOR_CONTROL_ENDPOINT === undefined) delete process.env.VECTOR_CONTROL_ENDPOINT;
      else process.env.VECTOR_CONTROL_ENDPOINT = previous.VECTOR_CONTROL_ENDPOINT;
    },
    /** Resolve once the server process has exited (after `stop()`). */
    exited() { return child.exitCode !== null ? Promise.resolve() : exited.then(() => undefined); },
    output,
  };
}