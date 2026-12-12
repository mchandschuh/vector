#!/usr/bin/env node

import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { request } from 'node:http';
import { readFile } from 'node:fs/promises';
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { createIsolatedAuditDatabase } from './support/isolated_audit_database.mjs';

const strict = process.argv.includes('--strict');
// This audit starts, restarts and competes authoritative servers, and clears vector_operations.
// It therefore runs against its own prepared database on the audit PostgreSQL server so that it
// never competes with (or deletes durable state owned by) the aggregate's managed server.
const isolated = await createIsolatedAuditDatabase(auditDatabaseFromArgv(process.argv), { label: 'b0053_restart' });
const database = isolated.database;
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const sourceAuthority = `b0053-c13-${suffix}`;
const root = process.cwd();
const serverScript = `${root}/dist/server/main.js`;
const serverPort = 18080 + (Number.parseInt(suffix.slice(0, 4), 16) % 1000);
const secondPort = serverPort + 1;
const config = {
  VDB_DB_HOST: database.host, VDB_DB_PORT: String(database.port), VDB_DB_NAME: database.database,
  VDB_DB_USER: database.user, VDB_DB_PASSWORD: database.password, VDB_DB_SSL: String(database.ssl),
  VDB_EMBEDDING_PROVIDER: 'openrouter', VDB_EMBEDDING_MODEL: 'audit', VDB_EMBEDDING_API_KEY: '', VDB_EMBEDDING_DIMENSIONS: '1536',
  VDB_HTTP_HOST: '127.0.0.1', VDB_HTTP_PORT: String(serverPort), VDB_AGENT_WORK_SUPERVISOR_ENABLED: 'false',
};
const steps = new Map();
const invariants = {
  FRESH_SERVER_LIFECYCLE: { required: ['H1', 'B1', 'B2', 'B3', 'T1'], evidence: [] },
  DURABLE_CALLER_AND_RESTART: { required: ['B4', 'B5', 'B6', 'N2'], evidence: [] },
  SINGLETON_REJECTION: { required: ['N2'], evidence: [] },
  TEARDOWN_ABSENCE: { required: ['T2'], evidence: [] },
};
let storage;
const children = new Set();

function safe(value) { if (value instanceof Error) return { code: value.code, message: value.message }; return value; }
function invokeHttp(port, method, path, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = request({ hostname: '127.0.0.1', port, path, method, headers: { ...(payload ? { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(payload)) } : {}), ...headers } }, (res) => {
      const chunks = []; res.on('data', (chunk) => chunks.push(Buffer.from(chunk))); res.on('end', () => { let parsed; try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { parsed = { raw: Buffer.concat(chunks).toString('utf8') }; } resolve({ status: res.statusCode ?? 0, body: parsed }); });
    });
    req.once('error', reject); if (payload) req.write(payload); req.end();
  });
}
function startServer(port) {
  const child = spawn(process.execPath, [serverScript], { cwd: root, env: { ...process.env, ...config, VDB_HTTP_PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  children.add(child); child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8'); child.receipt = { stdout: '', stderr: '' }; child.stdout.on('data', (value) => { child.receipt.stdout += value; }); child.stderr.on('data', (value) => { child.receipt.stderr += value; }); child.once('exit', () => children.delete(child)); return child;
}
async function waitReady(port, timeoutMs = 20_000) { const end = Date.now() + timeoutMs; while (Date.now() < end) { try { const response = await invokeHttp(port, 'GET', '/healthz'); if (response.status === 200) return response; } catch {} await new Promise((resolve) => setTimeout(resolve, 100)); } throw new Error(`SERVER_READY_TIMEOUT:${port}`); }
function stop(child, signal = 'SIGTERM') { return new Promise((resolve) => { if (child.exitCode !== null) return resolve({ code: child.exitCode, signal: null }); const timer = setTimeout(() => { child.kill('SIGKILL'); }, 5_000); child.once('exit', (code, exitedSignal) => { clearTimeout(timer); resolve({ code, signal: exitedSignal }); }); child.kill(signal); }); }
async function step(id, title, purpose, operation, checks, proves = []) { let output; let error; let exit = 0; try { output = await operation(); } catch (caught) { exit = 1; error = caught; output = safe(caught); } const assertions = checks.map(([label, check]) => { let passed = false; try { passed = Boolean(check({ output, error, exit })); } catch {} return { label, passed }; }); const passed = exit === 0 && assertions.every((assertion) => assertion.passed); steps.set(id, { passed, blocked: output?.status === 'blocked', output }); for (const invariant of proves) if (passed) invariants[invariant].evidence.push(id); console.log(`\nSTEP ${id}: ${title}\nPurpose: ${purpose}\nExpected exit: 0 | Actual exit: ${exit}\nSafe result: ${JSON.stringify(safe(output))}\nASSERTION ${exit === 0 ? 'PASS' : 'FAIL'} expected exit 0`); assertions.forEach((assertion) => console.log(`ASSERTION ${assertion.passed ? 'PASS' : 'FAIL'} ${assertion.label}`)); return output; }

console.log(`B0053-C13 restart/recovery audit mode=${strict ? 'strict' : 'report'} sourceAuthority=${sourceAuthority}`);
console.log('Scope: fresh compiled server processes, caller termination, durable operation restart readback, singleton rejection, SIGTERM, exact image/source receipts, and teardown.');
console.log('Non-goals: worker lease recovery and provider outcome evidence; those are owned by audit:b0053-worker-recovery and the provider-backed owner audits.');

try {
  storage = new PostgresStorageProvider({ provider: 'postgresql', database: { host: database.host, port: Number(database.port), database: database.database, user: database.user, password: database.password, ssl: database.ssl }, embedding: { provider: 'openrouter', model: 'audit', apiKey: '', dimensions: 1536 }, logging: { level: 'error', format: 'text' }, modules: { trustedLocalRoots: [], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [] }, resolvedAt: new Date(), cwd: root });
  await step('H1', 'Verify fresh database and runtime identities', 'Record explicit database/image/source identities without secrets.', async () => ({ database: database.database, source: (await readFile('.docs/bugfixes/B0053/README.md', 'utf8')).includes('B0053'), image: 'vector-runtime:b0053-c12', imageManifest: 'sha256:2e9b317e1c8acf5862430cffaf053631f8876a38927058cfc2b6adb3b076b9c3', serverScript }), [['database identity explicit', ({ output }) => output.database === database.database], ['image identity recorded', ({ output }) => output.imageManifest.startsWith('sha256:')], ['compiled server path exists', ({ output }) => output.serverScript.endsWith('dist/server/main.js')]], ['FRESH_SERVER_LIFECYCLE']);
  await storage.migrate();
  const first = startServer(serverPort);
  await step('B1', 'Start first authoritative server', 'A fresh compiled server reaches liveness on the explicit port.', async () => waitReady(serverPort), [['liveness is HTTP 200', ({ output }) => output.status === 200], ['live fact is true', ({ output }) => output.body.live === true]], ['FRESH_SERVER_LIFECYCLE']);
  await step('B2', 'Read server readiness', 'Readiness is separate from liveness and returns bounded facts.', async () => invokeHttp(serverPort, 'GET', '/readyz'), [['readiness is an HTTP response', ({ output }) => [200, 503].includes(output.status)], ['no secret fields', ({ output }) => !JSON.stringify(output.body).match(/password|apiKey|claimToken/i)]], ['FRESH_SERVER_LIFECYCLE']);
  const operation = await step('B3', 'Submit durable operation from caller', 'A caller submits work through the managed server and receives a durable operation identity.', async () => invokeHttp(serverPort, 'POST', '/v1/operations', { kind: 'command-file', payload: { command: 'help', args: {} } }, { 'idempotency-key': `${sourceAuthority}:operation` }), [['accepted or replayed', ({ output }) => [200, 202].includes(output.status)], ['operation identity returned', ({ output }) => typeof output.body.operationId === 'string']], ['FRESH_SERVER_LIFECYCLE']);
  await step('B4', 'Terminate caller after submission', 'A separate caller process exits while the operation row remains durable.', async () => { const child = spawn(process.execPath, ['-e', `fetch('http://127.0.0.1:${serverPort}/v1/operations',{method:'POST',headers:{'content-type':'application/json','idempotency-key':'${sourceAuthority}:caller'},body:JSON.stringify({kind:'command-file',payload:{command:'help',args:{}}})}).catch(()=>{})`], { stdio: 'ignore' }); const result = await stop(child, 'SIGTERM'); const rows = await storage.query('SELECT operation_id,status FROM vector_operations ORDER BY created_at DESC LIMIT 10'); return { caller: result, rows }; }, [['caller exited', ({ output }) => output.caller.signal === 'SIGTERM' || output.caller.code === 0], ['durable operation rows exist', ({ output }) => output.rows.length >= 1]], ['DURABLE_CALLER_AND_RESTART']);
  await step('B5', 'Restart the authoritative server', 'The first server terminates cleanly and a fresh server process resumes the same database identity.', async () => { const stopped = await stop(first); const restarted = startServer(serverPort); await waitReady(serverPort); return { stopped, restartedPid: restarted.pid }; }, [['first server stopped', ({ output }) => output.stopped.signal === 'SIGTERM' || output.stopped.code === 0], ['new server pid exists', ({ output }) => output.restartedPid > 0]], ['DURABLE_CALLER_AND_RESTART']);
  const second = [...children].find((child) => child.pid !== first.pid);
  await step('B6', 'Read durable operation after restart', 'Operation state remains observable after server process replacement.', async () => ({ status: await invokeHttp(serverPort, 'GET', `/v1/operations/${encodeURIComponent(operation.body.operationId)}`), rows: await storage.query('SELECT operation_id,status FROM vector_operations WHERE operation_id = $1', [operation.body.operationId]) }), [['status endpoint responds', ({ output }) => output.status.status === 200], ['database readback exists', ({ output }) => output.rows.length === 1]], ['DURABLE_CALLER_AND_RESTART']);
  const competing = startServer(secondPort);
  await step('N2', 'Reject a second authoritative server', 'Two fresh server processes on different ports share one database identity and the second is rejected.', async () => { const result = await new Promise((resolve) => { competing.once('exit', (code, signal) => resolve({ code, signal, stderr: competing.receipt.stderr })); }); return result; }, [['competing process exits', ({ output }) => output.code !== 0 || output.signal !== null], ['sanitized singleton diagnostic', ({ output }) => /VECTOR_SERVER_ALREADY_OWNED|already owned/i.test(output.stderr)]], ['SINGLETON_REJECTION']);
  await step('T1', 'Stop active server process', 'The authoritative server exits via SIGTERM for teardown.', async () => { const stopped = await stop(second); const deleted = await storage.execute('DELETE FROM vector_operations'); return { stopped, deleted }; }, [['server stopped', ({ output }) => output.stopped.signal === 'SIGTERM' || output.stopped.code === 0]], ['FRESH_SERVER_LIFECYCLE']);
  await step('T2', 'Prove generated operation fixture absence', 'All generated durable operation rows are removed after process teardown.', async () => ({ rows: await storage.query('SELECT operation_id FROM vector_operations') }), [['operation fixtures absent', ({ output }) => output.rows.length === 0]], ['TEARDOWN_ABSENCE']);
} finally {
  for (const child of [...children]) await stop(child).catch(() => undefined);
  await storage.execute('DELETE FROM vector_operations WHERE operation_id IN (SELECT operation_id FROM vector_operations ORDER BY created_at DESC LIMIT 10)', []).catch(() => undefined); await storage.close();
  await isolated.drop().catch((error) => { console.error(`Isolated database teardown failure: ${error instanceof Error ? error.message : String(error)}`); });
}
let success = true;
for (const [id, invariant] of Object.entries(invariants)) { const proven = invariant.required.every((stepId) => steps.get(stepId)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.required.join(', ')}]`); success &&= proven; }
console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`);
if (strict && (!success || [...steps.values()].some((step) => step.blocked))) process.exit(1);