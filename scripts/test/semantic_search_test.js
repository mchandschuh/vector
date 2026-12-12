#!/usr/bin/env node
import { auditDatabaseArgs, auditDatabaseFromArgv } from '../auditConfiguration.js';
import { createIsolatedAuditDatabase } from './support/isolated_audit_database.mjs';
import { startManagedVectorServer } from './support/managed_vector_server.mjs';
// The embedding provider is server configuration under managed routing, so this audit runs its
// own server (configured for the offline embedding stub) against its own prepared database.
const isolatedDatabase = await createIsolatedAuditDatabase(auditDatabaseFromArgv(process.argv), { label: 'semantic' });
const auditDatabase = isolatedDatabase.database;
const databaseArgs = isolatedDatabase.args;

/** Offline operator audit for vector/hybrid search and embedding lifecycle behavior. */
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import pg from 'pg';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const CLI = join(ROOT, 'src', 'cli', 'main.ts');
const STUB = join(ROOT, 'scripts', 'test', 'support', 'embedding_stub_server.js');
const STRICT = process.argv.includes('--strict');
const RUN_ID = `${Date.now()}_${process.pid}`;
const NAMESPACE = `semantic_audit_${RUN_ID}`;
const OTHER_NAMESPACE = `semantic_other_${RUN_ID}`;
const WAIT_NAMESPACE = `semantic_wait_${RUN_ID}`;
const STATUS_NAMESPACE = `semantic_status_${RUN_ID}`;
const DOCTOR_NAMESPACE = `semantic_doctor_${RUN_ID}`;
const RETRY_RECORD = `semantic_retry_${RUN_ID}`;
const FAILURE_RECORD = `semantic_failure_${RUN_ID}`;
const WRONG_TYPE_RECORD = `semantic_wrong_type_${RUN_ID}`;
const WRONG_TYPE_SCHEMA = `semantic_wrong_type_schema_${RUN_ID}`;
const WRONG_ANY_RECORD = `semantic_wrong_any_${RUN_ID}`;
const WRONG_ALL_RECORD = `semantic_wrong_all_${RUN_ID}`;
const OTHER_NAMESPACE_RECORD = `semantic_other_ns_${RUN_ID}`;
const FAILURE_CONTROL_RECORD = `semantic_completed_control_${RUN_ID}`;
const RANK_EXACT = `semantic_rank_exact_${RUN_ID}`;
const RANK_CLOSE = `semantic_rank_close_${RUN_ID}`;
const RANK_WEAK = `semantic_rank_weak_${RUN_ID}`;
const RANK_LEXICAL = `semantic_rank_lexical_${RUN_ID}`;
const API_KEY = `audit-secret-${RUN_ID}`;
const tempDirectory = mkdtempSync(join(tmpdir(), 'vector-semantic-audit-'));
const noProviderDirectory = mkdtempSync(join(tmpdir(), 'vector-semantic-no-provider-'));
const stateFile = join(tempDirectory, 'state.json');
const results = [];
const invariants = {
  HELP_DOCUMENTS_SEARCH_SURFACE: false,
  RETRY_AND_EMBEDDING_LIFECYCLE_ARE_TRUTHFUL: false,
  SEARCH_FILTERS_ARE_ENFORCED: false,
  VECTOR_AND_HYBRID_RANKING_IS_CORRECT: false,
  EMBEDDING_FAILURES_ARE_REDACTED_AND_EXCLUDED: false,
  WAIT_FOR_EMBEDDING_FLAG: false,
  EMBEDDINGS_STATUS_AND_ETA: false,
  DOCTOR_EMBEDDING_QUEUE_HARD_ERROR: false,
  FIXTURES_ARE_TORN_DOWN: false,
};
let cleanupRegistered = false;
const { Pool } = pg;
const pool = new Pool({ connectionString: databaseUrl() });
writeFileSync(join(noProviderDirectory, '.vdbrc'), JSON.stringify({ embedding: { provider: '', model: 'audit-embedding-model' } }));

function state() { return JSON.parse(readFileSync(stateFile, 'utf8')); }
function setState(patch) { writeFileSync(stateFile, JSON.stringify({ ...state(), ...patch })); }
function parseJson(text) { try { return JSON.parse(text.trim()); } catch { return undefined; } }
function check(label, predicate) { const fn = ({ json, stdout, stderr }) => predicate({ json, stdout, stderr }); fn.label = label; return fn; }
function text(label, value) { return check(label, ({ stdout, stderr }) => `${stdout}\n${stderr}`.includes(value)); }
function quote(value) { return /^[A-Za-z0-9_./:-]+$/.test(value) ? value : JSON.stringify(value); }
function databaseUrl() {
  const host = auditDatabase.host;
  const port = auditDatabase.port;
  const database = auditDatabase.database;
  const user = auditDatabase.user;
  const password = auditDatabase.password;
  return `postgresql://${user}:${password}@${host}:${port}/${database}${auditDatabase.ssl ? '?sslmode=require' : ''}`;
}
function environment() {
  const port = state().port;
  const env = {
    ...process.env,
    FORCE_COLOR: '0',
    VDB_EMBEDDING_PROVIDER: 'openrouter',
    VDB_EMBEDDING_MODEL: 'audit-embedding-model',
    VDB_EMBEDDING_API_KEY: API_KEY,
    VDB_EMBEDDING_BASE_URL: `http://127.0.0.1:${port}`,
    VDB_EMBEDDING_DIMENSIONS: '1536',
  };
  for (const key of [
    'VDB_MODULE_TRUSTED_LOCAL_ROOTS',
    'VDB_MODULE_ALLOW_PACKAGE_RESOLUTION',
    'VDB_MODULE_REQUIRED_INTEGRITY',
    'VDB_COMMAND_PATHS',
  ]) delete env[key];
  return env;
}
// `init` (bootstrap) and `doctor` (emergency recovery) stay on the explicit local path, so the
// doctor steps keep their per-process provider configuration. Every other command is routed
// through the managed Vector HTTP server.
function localPrefix(args) { return ['init', 'doctor'].includes(args[0]) ? ['--local'] : []; }
function run(id, purpose, args, expectedExit, checks, options = {}) {
  console.log(`\n${'='.repeat(100)}\n${id}: ${purpose}\nUser command: vector ${args.map(quote).join(' ')}\nProcess: ${TSX} ${CLI} ${args.map(quote).join(' ')}`);
  const execution = spawnSync(TSX, [CLI, ...localPrefix(args), ...args, ...databaseArgs], { cwd: options.cwd ?? ROOT, encoding: 'utf8', env: options.env ?? environment() });
  const stdout = execution.stdout || ''; const stderr = execution.stderr || ''; const exit = execution.status ?? 1;
  const json = parseJson(stdout) ?? parseJson(stderr);
  console.log(`--- STDOUT ---\n${stdout || '(empty)'}--- STDERR ---\n${stderr || '(empty)'}--- EXIT ---\n${exit}`);
  let passed = exit === expectedExit;
  const evidence = [`${passed ? 'PASS' : 'FAIL'} exit ${exit} (expected ${expectedExit})`];
  for (const assertion of checks) { const ok = assertion({ json, stdout, stderr }); evidence.push(`${ok ? 'PASS' : 'FAIL'} ${assertion.label}`); passed &&= ok; }
  evidence.forEach((item) => console.log(`- ${item}`));
  results.push({ id, passed, evidence });
  return { passed, json, stdout, stderr };
}
function start(id, purpose, args, expectedExit, checks, options = {}) {
  console.log(`\n${'='.repeat(100)}\n${id}: ${purpose}\nUser command: vector ${args.map(quote).join(' ')}\nProcess: ${TSX} ${CLI} ${args.map(quote).join(' ')}`);
  const child = spawn(TSX, [CLI, ...localPrefix(args), ...args, ...databaseArgs], { cwd: options.cwd ?? ROOT, encoding: 'utf8', env: options.env ?? environment() });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const result = new Promise((resolve) => child.on('close', (status) => {
    const exit = status ?? 1;
    const json = parseJson(stdout) ?? parseJson(stderr);
    console.log(`--- STDOUT ---\n${stdout || '(empty)'}--- STDERR ---\n${stderr || '(empty)'}--- EXIT ---\n${exit}`);
    let passed = exit === expectedExit;
    const evidence = [`${passed ? 'PASS' : 'FAIL'} exit ${exit} (expected ${expectedExit})`];
    for (const assertion of checks) { const ok = assertion({ json, stdout, stderr }); evidence.push(`${ok ? 'PASS' : 'FAIL'} ${assertion.label}`); passed &&= ok; }
    evidence.forEach((item) => console.log(`- ${item}`));
    results.push({ id, passed, evidence });
    resolve({ passed, json, stdout, stderr });
  }));
  return { child, result };
}
async function waitForQueueRow(logicalId, timeoutMs = 5_000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const rows = await pool.query('SELECT record_id FROM record_versions WHERE logical_id = $1', [logicalId]);
    if (rows.rows[0]?.record_id) return rows.rows[0].record_id;
    if (Date.now() >= deadline) throw new Error(`Timed out waiting for record ${logicalId}`);
    await sleep(50);
  }
}
async function waitForLatestQueueRow(logicalId, timeoutMs = 5_000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const rows = await pool.query('SELECT rv.record_id FROM record_versions rv JOIN embedding_queue eq ON eq.record_id = rv.record_id WHERE rv.logical_id = $1 AND rv.version > 1 ORDER BY rv.version DESC LIMIT 1', [logicalId]);
    if (rows.rows[0]?.record_id) return rows.rows[0].record_id;
    if (Date.now() >= deadline) throw new Error(`Timed out waiting for latest record ${logicalId}`);
    await sleep(50);
  }
}
async function seedQueueFixture(namespace, logicalId, status, completedAt = false) {
  const recordId = `${logicalId}_record`;
  await pool.query('INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, created_by, created_at, updated_at) VALUES ($1, $2, \'note\', \'user\', $3, \'semantic-audit\', NOW(), NOW())', [logicalId, namespace, recordId]);
  await pool.query('INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, evidence_mode, created_by, created_at) VALUES ($1, $2, $3, \'note\', \'user\', 1, true, \'active\', \'none-explicit\', \'semantic-audit\', NOW())', [recordId, logicalId, namespace]);
  await pool.query('INSERT INTO embedding_queue (record_id, namespace, logical_id, status, attempt_count, next_attempt_at, enqueued_at) VALUES ($1, $2, $3, \'pending\', 0, NOW(), NOW())', [recordId, namespace, logicalId]);
  if (status === 'in_progress') await pool.query("UPDATE embedding_queue SET status = 'in_progress', claimed_by = 'semantic-audit-worker', claimed_at = NOW() WHERE record_id = $1", [recordId]);
  if (status === 'completed') await pool.query("UPDATE embedding_queue SET status = 'completed', completed_at = NOW() - INTERVAL '1 hour' WHERE record_id = $1", [recordId]);
  if (status === 'failed') await pool.query("UPDATE embedding_queue SET status = 'failed', last_error = 'semantic audit failure' WHERE record_id = $1", [recordId]);
  return recordId;
}
async function seedQueueRows(namespace, count, status, completedAt = false) {
  const ids = [];
  for (let index = 0; index < count; index++) ids.push(await seedQueueFixture(namespace, `${namespace}_${status}_${index}_${RUN_ID}`, status, completedAt));
  return ids;
}
async function failQueueForLogicalId(logicalId) {
  await pool.query("UPDATE embedding_queue SET status = 'failed', last_error = 'semantic audit waited failure' WHERE logical_id = $1", [logicalId]);
}
async function cleanup() {
  if (cleanupRegistered) for (const namespace of [DOCTOR_NAMESPACE, STATUS_NAMESPACE, WAIT_NAMESPACE, OTHER_NAMESPACE, NAMESPACE]) spawnSync(TSX, [CLI, ...databaseArgs, 'namespace', 'delete', namespace, '--force', '--json'], { cwd: ROOT, encoding: 'utf8', env: environment() });
  if (!stub.killed) {
    const exited = new Promise((resolve) => stub.once('exit', resolve));
    stub.kill('SIGTERM');
    await Promise.race([exited, sleep(1_000)]);
  }
  managedServer?.stop();
  await managedServer?.exited();
  await pool.end();
  await isolatedDatabase.drop().catch((error) => { console.error(`Isolated database teardown failure: ${error instanceof Error ? error.message : String(error)}`); });
  rmSync(noProviderDirectory, { recursive: true, force: true });
  rmSync(tempDirectory, { recursive: true, force: true });
}
function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

writeFileSync(stateFile, JSON.stringify({ retryNext: 0, failNext: 0, requestCount: 0, retryResponses: 0, failureResponses: 0, successResponses: 0, inputs: [] }));
const stub = spawn(process.execPath, [STUB, stateFile, API_KEY], { cwd: ROOT, stdio: 'ignore' });
for (let attempt = 0; !state().port && attempt < 50; attempt++) await sleep(20);
if (!state().port) throw new Error('Embedding stub failed to start');
const serverEnvironment = Object.fromEntries(Object.entries(environment()).filter(([key]) => key.startsWith('VDB_EMBEDDING_')));
let managedServer;
try {
  managedServer = await startManagedVectorServer({ database: auditDatabase, dedicated: true, env: { ...serverEnvironment, VDB_EMBEDDING_SUPERVISOR_ENABLED: 'false', VDB_AGENT_WORK_SUPERVISOR_ENABLED: 'false' } });
} catch (error) {
  await cleanup();
  throw error;
}
process.once('exit', () => managedServer.stop());
process.once('SIGTERM', () => { managedServer.stop(); process.exit(143); });

console.log('Semantic search and embedding lifecycle audit context');
console.log(`Repository: ${ROOT}\nStrict mode: ${STRICT}\nNamespace: ${NAMESPACE}\nEmbedding stub: http://127.0.0.1:${state().port}`);
console.log('Scope: core semantic search and embedding lifecycle only; module-source verification and module installation are explicit non-goals.');
console.log('Invariants: clean module-runtime preflight, discoverable filters, retry lifecycle, vector/hybrid ranking, tag scoping, failure redaction, and fixture teardown.');
const activeInstallations = await pool.query("SELECT namespace, module_id, source_location FROM installed_modules WHERE status = 'active' ORDER BY namespace, module_id");
const preflight = {
  id: 'S0',
  passed: activeInstallations.rows.length === 0,
  evidence: activeInstallations.rows.length === 0
    ? ['PASS no active persisted module installations in the shared audit database']
    : [`FAIL active persisted module installations contaminate this core-only audit: ${activeInstallations.rows.map((row) => `${row.namespace}/${row.module_id}@${row.source_location}`).join(', ')}`],
};
console.log(`\n${'='.repeat(100)}\nS0: verify clean persisted module runtime\nPurpose: fail before fixture mutation when another test owns active persisted module state.\n${preflight.evidence.join('\n')}`);
results.push(preflight);
if (!preflight.passed) {
  console.log('Semantic search audit BLOCKED: no semantic fixture, installation, or namespace was changed.');
  await cleanup();
  if (STRICT) process.exitCode = 1;
} else {
await pool.query("DELETE FROM namespaces WHERE name LIKE 'semantic_%'");

const help = run('H1', 'search help', ['search', '--help'], 0, [
  text('identifies search command', 'vector search <query>'),
  text('documents vector mode', '--keyword'),
  text('documents hybrid mode', '--hybrid'),
  text('documents tag-any filter', '--tags-any'),
  text('documents tag-all filter', '--tags-all'),
]);
invariants.HELP_DOCUMENTS_SEARCH_SURFACE = help.passed;

run('B1', 'initialize database', ['init', '--json'], 0, [check('reports healthy storage', ({ json }) => json?.health?.ok === true)]);
const namespace = run('B2', 'create isolated namespace', ['namespace', 'create', NAMESPACE, '--json'], 0, [check('creates exact namespace', ({ json }) => json?.name === NAMESPACE)]);
const otherNamespace = run('B2a', 'create competing namespace', ['namespace', 'create', OTHER_NAMESPACE, '--json'], 0, [check('creates exact competing namespace', ({ json }) => json?.name === OTHER_NAMESPACE)]);
cleanupRegistered = namespace.passed && otherNamespace.passed;

setState({ retryNext: 1 });
const created = run('B3', 'enqueue a retry-tested semantic record', ['add', '--namespace', NAMESPACE, '--type', 'decision', '--logical-id', RETRY_RECORD, '--title', 'PostgreSQL semantic record', '--content', 'PostgreSQL vector database retrieval for semantic agents.', '--tags', 'semantic', 'reviewed', '--json'], 0, [check('queue-first write remains pending', ({ json }) => json?.logicalId === RETRY_RECORD && json?.embeddingState === 'pending')]);
const workerProcess = start('B3a', 'process the queued record through the supported embedding worker', ['embeddings', 'process', '--namespace', NAMESPACE, '--once', '--json'], 0, [check('worker completes the retry-tested record', ({ json }) => json?.completed >= 1 && json?.processed >= 1)], { env: environment() });
const workerResult = await workerProcess.result;
const createdState = state();
const retrieved = run('B4', 'retrieve embedded record', ['get', RETRY_RECORD, '--namespace', NAMESPACE, '--json'], 0, [check('reports completed embedding with timestamp', ({ json }) => json?.embeddingState === 'completed' && typeof json?.embeddedAt === 'string')]);
const wrongTypeSchema = run('B4a', 'register permissive alternate-type schema', ['schema', 'register', '--namespace', NAMESPACE, '--target', `alternate_${RUN_ID}`, '--logical-id', WRONG_TYPE_SCHEMA, '--schema', '{"type":"object"}', '--json'], 0, [check('registers alternate type schema', ({ json }) => json?.logicalId === WRONG_TYPE_SCHEMA)]);
const wrongType = run('B4b', 'create wrong-type filter control', ['add', '--namespace', NAMESPACE, '--type', `alternate_${RUN_ID}`, '--logical-id', WRONG_TYPE_RECORD, '--title', 'Wrong type', '--content', 'PostgreSQL vector database retrieval for semantic agents.', '--tags', 'semantic', 'reviewed', '--json'], 0, [check('creates wrong-type control', ({ json }) => json?.logicalId === WRONG_TYPE_RECORD)]);
const wrongAny = run('B4c', 'create tags-any negative control', ['add', '--namespace', NAMESPACE, '--type', 'decision', '--logical-id', WRONG_ANY_RECORD, '--title', 'Wrong any tag', '--content', 'PostgreSQL vector database retrieval for semantic agents.', '--tags', 'other', 'reviewed', '--json'], 0, [check('creates tags-any control', ({ json }) => json?.logicalId === WRONG_ANY_RECORD)]);
const wrongAll = run('B4d', 'create tags-all negative control', ['add', '--namespace', NAMESPACE, '--type', 'decision', '--logical-id', WRONG_ALL_RECORD, '--title', 'Wrong all tag', '--content', 'PostgreSQL vector database retrieval for semantic agents.', '--tags', 'semantic', '--json'], 0, [check('creates tags-all control', ({ json }) => json?.logicalId === WRONG_ALL_RECORD)]);
const crossNamespace = run('B4e', 'create cross-namespace duplicate control', ['add', '--namespace', OTHER_NAMESPACE, '--type', 'decision', '--logical-id', OTHER_NAMESPACE_RECORD, '--title', 'Cross namespace duplicate', '--content', 'PostgreSQL vector database retrieval for semantic agents.', '--tags', 'semantic', 'reviewed', '--json'], 0, [check('creates cross-namespace control', ({ json }) => json?.logicalId === OTHER_NAMESPACE_RECORD)]);
invariants.RETRY_AND_EMBEDDING_LIFECYCLE_ARE_TRUTHFUL = created.passed && workerResult.passed && retrieved.passed && createdState.retryResponses === 1 && createdState.successResponses >= 1;
results.push({ id: 'B3b', passed: createdState.retryResponses === 1, evidence: [`${createdState.retryResponses === 1 ? 'PASS' : 'FAIL'} stub issued exactly one retried rate-limit response`] });

const vectorBefore = run('B5', 'run scoped semantic search with independent negative controls', ['search', 'PostgreSQL', '--namespace', NAMESPACE, '--type', 'decision', '--tags-any', 'semantic', '--tags-all', 'semantic', 'reviewed', '--limit', '20', '--json'], 0, [check('returns target and excludes type/tag/namespace controls', ({ json }) => json?.mode === 'vector' && json?.hits?.some((hit) => hit.logicalId === RETRY_RECORD && hit.score > 0.99) && !json.hits?.some((hit) => [WRONG_TYPE_RECORD, WRONG_ANY_RECORD, WRONG_ALL_RECORD, OTHER_NAMESPACE_RECORD].includes(hit.logicalId)))]);
const hybrid = run('B6', 'run scoped hybrid search', ['search', 'PostgreSQL', '--namespace', NAMESPACE, '--type', 'decision', '--hybrid', '--tags-all', 'semantic', 'reviewed', '--limit', '20', '--json'], 0, [check('returns the precisely scoped hybrid record', ({ json }) => json?.mode === 'hybrid' && json?.hits?.length === 1 && json.hits[0]?.logicalId === RETRY_RECORD && typeof json.hits[0].score === 'number')]);
const updated = run('B7', 'enqueue updated title and content for re-embedding', ['update', RETRY_RECORD, '--namespace', NAMESPACE, '--title', 'Queue delivery record', '--content', 'Message queue broker delivery for asynchronous workers.', '--json'], 0, [check('returns new pending version', ({ json }) => json?.logicalId === RETRY_RECORD && json?.version === 2 && json?.embeddingState === 'pending')]);
const updateWorker = run('B7a', 'process the updated record through the embedding worker', ['embeddings', 'process', '--namespace', NAMESPACE, '--once', '--json'], 0, [check('worker completes the updated record', ({ json }) => json?.completed >= 1)]);
const updatedGet = run('B7b', 'retrieve the completed updated record', ['get', RETRY_RECORD, '--namespace', NAMESPACE, '--json'], 0, [check('reports completed current version', ({ json }) => json?.currentVersion === 2 && json?.embeddingState === 'completed')]);
const vectorAfter = run('B8', 'prove the current re-embedding replaced its former PostgreSQL vector', ['search', 'PostgreSQL', '--namespace', NAMESPACE, '--type', 'decision', '--tags-all', 'semantic', 'reviewed', '--limit', '20', '--json'], 0, [check('current record has zero similarity, so its superseded vector cannot influence results', ({ json }) => json?.hits?.find((hit) => hit.logicalId === RETRY_RECORD)?.score < 0.01)]);
const history = run('B9', 'inspect re-embedding lifecycle history', ['history', RETRY_RECORD, '--namespace', NAMESPACE, '--json'], 0, [check('both immutable versions are embedded', ({ json }) => json?.versions?.length === 2 && json.versions.every((version) => version.embeddingState === 'completed'))]);
const templateRedaction = !state().inputs.join('\n').includes(API_KEY) && state().inputs.some((input) => input.includes('PostgreSQL semantic record'));
invariants.SEARCH_FILTERS_ARE_ENFORCED = wrongTypeSchema.passed && wrongType.passed && wrongAny.passed && wrongAll.passed && crossNamespace.passed && vectorBefore.passed && hybrid.passed && updated.passed && updateWorker.passed && updatedGet.passed && vectorAfter.passed && history.passed && templateRedaction;
invariants.SEARCH_FILTERS_ARE_ENFORCED = wrongTypeSchema.passed && wrongType.passed && wrongAny.passed && wrongAll.passed && crossNamespace.passed && vectorBefore.passed && hybrid.passed && updated.passed && vectorAfter.passed && history.passed && templateRedaction;
const rankingExact = run('R1', 'enqueue exact semantic ranking control', ['add', '--namespace', NAMESPACE, '--type', 'decision', '--logical-id', RANK_EXACT, '--title', 'ranking exact', '--content', 'ranking exact semantic document', '--tags', 'ranking', '--json'], 0, [check('exact vector control is pending', ({ json }) => json?.embeddingState === 'pending')]);
const rankingClose = run('R2', 'enqueue close semantic ranking control', ['add', '--namespace', NAMESPACE, '--type', 'decision', '--logical-id', RANK_CLOSE, '--title', 'ranking close', '--content', 'ranking close semantic document', '--tags', 'ranking', '--json'], 0, [check('close vector control is pending', ({ json }) => json?.embeddingState === 'pending')]);
const rankingWeak = run('R3', 'enqueue weak semantic ranking control', ['add', '--namespace', NAMESPACE, '--type', 'decision', '--logical-id', RANK_WEAK, '--title', 'ranking weak', '--content', 'ranking weak semantic document', '--tags', 'ranking', '--json'], 0, [check('weak vector control is pending', ({ json }) => json?.embeddingState === 'pending')]);
const rankingLexical = run('R4', 'enqueue lexical-only ranking control', ['add', '--namespace', NAMESPACE, '--type', 'decision', '--logical-id', RANK_LEXICAL, '--title', 'lexical ranking query ranking query ranking query', '--content', 'unrelated lexical-only document', '--tags', 'ranking', '--json'], 0, [check('lexical control is pending', ({ json }) => json?.embeddingState === 'pending')]);
const rankingWorker = run('R4a', 'process all queued ranking controls', ['embeddings', 'process', '--namespace', NAMESPACE, '--once', '--json'], 0, [check('worker completes all four ranking controls', ({ json }) => json?.completed >= 4)]);
const rankingVector = run('R5', 'prove vector ranking over multiple eligible results', ['search', 'ranking query', '--namespace', NAMESPACE, '--type', 'decision', '--tags-all', 'ranking', '--limit', '20', '--json'], 0, [check('orders exact then close then weak before the zero-similarity lexical control, with decreasing scores', ({ json }) => {
  const hits = json?.hits ?? []; const ids = hits.map((hit) => hit.logicalId); const scores = hits.map((hit) => hit.score);
  return ids.join(',') === [RANK_EXACT, RANK_CLOSE, RANK_WEAK, RANK_LEXICAL].join(',') && scores[0] > scores[1] && scores[1] > scores[2] && scores[2] > scores[3];
})]);
const rankingHybrid = run('R6', 'prove hybrid reciprocal-rank fusion promotes the keyword-plus-vector control', ['search', 'ranking query', '--namespace', NAMESPACE, '--type', 'decision', '--tags-all', 'ranking', '--hybrid', '--limit', '20', '--json'], 0, [check('returns the lexical-plus-vector control first, followed by vector-only controls in vector rank order', ({ json }) => {
  const ids = (json?.hits ?? []).map((hit) => hit.logicalId);
  return ids.join(',') === [RANK_LEXICAL, RANK_EXACT, RANK_CLOSE, RANK_WEAK].join(',');
})]);
invariants.VECTOR_AND_HYBRID_RANKING_IS_CORRECT = rankingExact.passed && rankingClose.passed && rankingWeak.passed && rankingLexical.passed && rankingWorker.passed && rankingVector.passed && rankingHybrid.passed;

setState({ failNext: 1 });
const failedWrite = run('B10', 'enqueue a terminal-failure fixture without rejecting durable record creation', ['add', '--namespace', NAMESPACE, '--type', 'decision', '--logical-id', FAILURE_RECORD, '--title', 'Embedding failure fixture', '--content', 'This record triggers a synthetic embedding failure.', '--tags', 'semantic', '--json'], 0, [check('reports pending embedding state', ({ json }) => json?.logicalId === FAILURE_RECORD && json?.embeddingState === 'pending')]);
const failedRecordId = await waitForQueueRow(FAILURE_RECORD);
await pool.query('UPDATE embedding_queue SET attempt_count = 4, next_attempt_at = NOW() WHERE record_id = $1', [failedRecordId]);
const failureWorker = run('B10a', 'process the fixture at its final bounded attempt', ['embeddings', 'process', '--namespace', NAMESPACE, '--once', '--json'], 1, [check('worker records one terminal failure', ({ json }) => json?.failed === 1), check('incomplete provider work is non-zero', ({ stdout, stderr }) => `${stdout}\n${stderr}`.includes('failed'))]);
const failedGet = run('B11', 'retrieve failed embedding record', ['get', FAILURE_RECORD, '--namespace', NAMESPACE, '--json'], 0, [check('persists the record with failed state', ({ json }) => json?.embeddingState === 'failed')]);
const failureControl = run('B11a', 'enqueue a healthy control with equivalent failed-record search content', ['add', '--namespace', NAMESPACE, '--type', 'decision', '--logical-id', FAILURE_CONTROL_RECORD, '--title', 'Embedding failure control', '--content', 'This record triggers a synthetic embedding failure.', '--tags', 'semantic', '--json'], 0, [check('control remains queue-first', ({ json }) => json?.logicalId === FAILURE_CONTROL_RECORD && json?.embeddingState === 'pending')]);
const failureControlWorker = run('B11a-w', 'process the healthy failure-exclusion control', ['embeddings', 'process', '--namespace', NAMESPACE, '--once', '--json'], 0, [check('worker completes the healthy control', ({ json }) => json?.completed >= 1)]);
const failureControlGet = run('B11a-g', 'retrieve the completed failure-exclusion control', ['get', FAILURE_CONTROL_RECORD, '--namespace', NAMESPACE, '--json'], 0, [check('control embedding is completed', ({ json }) => json?.embeddingState === 'completed')]);
const excludesFailedRecord = run('B11b', 'restore provider health and isolate failed-embedding exclusion with equivalent semantic content', ['search', 'This record triggers a synthetic embedding failure.', '--namespace', NAMESPACE, '--limit', '20', '--json'], 0, [check('returns completed content-equivalent control but excludes failed logical record', ({ json }) => json?.hits?.some((hit) => hit.logicalId === FAILURE_CONTROL_RECORD) && !json.hits?.some((hit) => hit.logicalId === FAILURE_RECORD))]);
setState({ failNext: 1 });
const failedSearch = run('B12', 'surface provider failure without leaking the configured key', ['search', 'synthetic failure', '--namespace', NAMESPACE, '--json'], 1, [check('redacts embedding API key from output', ({ stdout, stderr }) => !`${stdout}\n${stderr}`.includes(API_KEY))]);
const recovered = run('B12a', 'enqueue a new current version after provider recovery', ['update', FAILURE_RECORD, '--namespace', NAMESPACE, '--content', 'PostgreSQL vector database retrieval after retry.', '--json'], 0, [check('new version is pending', ({ json }) => json?.version === 2 && json?.embeddingState === 'pending')]);
const recoveryWorker = run('B12a-w', 'process the recovered current version', ['embeddings', 'process', '--namespace', NAMESPACE, '--once', '--json'], 0, [check('worker completes the recovered version', ({ json }) => json?.completed >= 1)]);
const recoveredGet = run('B12a-g', 'retrieve the recovered current version', ['get', FAILURE_RECORD, '--namespace', NAMESPACE, '--json'], 0, [check('new current version has a completed embedding', ({ json }) => json?.currentVersion === 2 && json?.embeddingState === 'completed')]);
const searchableAfterRetry = run('B12b', 'prove recovered record becomes vector searchable', ['search', 'PostgreSQL', '--namespace', NAMESPACE, '--limit', '20', '--json'], 0, [check('returns recovered record', ({ json }) => json?.hits?.some((hit) => hit.logicalId === FAILURE_RECORD))]);
invariants.EMBEDDING_FAILURES_ARE_REDACTED_AND_EXCLUDED = failedWrite.passed && failureWorker.passed && failedGet.passed && failureControl.passed && failureControlWorker.passed && failureControlGet.passed && excludesFailedRecord.passed && failedSearch.passed && recovered.passed && recoveryWorker.passed && recoveredGet.passed && searchableAfterRetry.passed && state().failureResponses === 2;

const waitNamespace = run('W0', 'create wait-audit namespace', ['namespace', 'create', WAIT_NAMESPACE, '--json'], 0, [check('creates wait namespace', ({ json }) => json?.name === WAIT_NAMESPACE)]);
const waitRecord = run('W1', 'add without --wait-for-embedding and retain durable queue coverage', ['add', '--namespace', WAIT_NAMESPACE, '--type', 'note', '--logical-id', `semantic_wait_default_${RUN_ID}`, '--content', 'Wait default queue coverage.', '--json'], 0, [check('default add succeeds without waiting', ({ json }) => json?.logicalId === `semantic_wait_default_${RUN_ID}`)]);
const waitRecordId = await waitForQueueRow(`semantic_wait_default_${RUN_ID}`);
const waitRow = await pool.query('SELECT status FROM embedding_queue WHERE record_id = $1', [waitRecordId]);
const waitUpdateProcess = start('W2', 'update with --wait-for-embedding and observe completion', ['update', `semantic_wait_default_${RUN_ID}`, '--namespace', WAIT_NAMESPACE, '--content', 'Waited update completion.', '--wait-for-embedding', '--json'], 0, [check('waited update succeeds', ({ json }) => json?.logicalId === `semantic_wait_default_${RUN_ID}` && json?.version === 2)], { env: { ...environment(), VDB_NAMESPACE: WAIT_NAMESPACE } });
const waitedUpdateRecordId = await waitForLatestQueueRow(`semantic_wait_default_${RUN_ID}`);
await pool.query("UPDATE embedding_queue SET status = 'completed', completed_at = NOW(), claimed_by = NULL, claimed_at = NULL WHERE record_id = $1", [waitedUpdateRecordId]);
await pool.query("UPDATE embedding_queue SET status = 'completed', completed_at = NOW(), claimed_by = NULL, claimed_at = NULL WHERE namespace = $1 AND logical_id = $2 AND record_id <> $3", [WAIT_NAMESPACE, `semantic_wait_default_${RUN_ID}`, waitedUpdateRecordId]);
const waitUpdate = await waitUpdateProcess.result;
const waitUpdateRow = await pool.query('SELECT status, completed_at FROM embedding_queue WHERE namespace = $1 AND logical_id = $2', [WAIT_NAMESPACE, `semantic_wait_default_${RUN_ID}`]);
setState({ failNext: 1 });
const waitFailureProcess = start('W3', 'add with --wait-for-embedding and observe failure outcome', ['add', '--namespace', WAIT_NAMESPACE, '--type', 'note', '--logical-id', `semantic_wait_failure_${RUN_ID}`, '--content', 'Waited failure.', '--wait-for-embedding', '--wait-timeout', '5', '--json'], 0, [check('waited add remains durable', ({ json }) => json?.logicalId === `semantic_wait_failure_${RUN_ID}`)], { env: { ...environment(), VDB_NAMESPACE: WAIT_NAMESPACE } });
await waitForQueueRow(`semantic_wait_failure_${RUN_ID}`);
await sleep(500);
await failQueueForLogicalId(`semantic_wait_failure_${RUN_ID}`);
const waitFailure = await waitFailureProcess.result;
const waitFailureRow = await pool.query('SELECT status, last_error FROM embedding_queue WHERE namespace = $1 AND logical_id = $2', [WAIT_NAMESPACE, `semantic_wait_failure_${RUN_ID}`]);
invariants.WAIT_FOR_EMBEDDING_FLAG = waitNamespace.passed && waitRecord.passed && waitRow.rows.length === 1 && waitUpdate.passed && waitUpdateRow.rows[0]?.status === 'completed' && waitUpdateRow.rows[0]?.completed_at !== null && waitFailure.passed && waitFailureRow.rows[0]?.status === 'failed' && Boolean(waitFailureRow.rows[0]?.last_error);
results.push({ id: 'W1a', passed: waitRow.rows.length === 1, evidence: [`${waitRow.rows.length === 1 ? 'PASS' : 'FAIL'} default add has a durable queue row`] });
results.push({ id: 'W2a', passed: waitUpdateRow.rows[0]?.status === 'completed', evidence: [`${waitUpdateRow.rows[0]?.status === 'completed' ? 'PASS' : 'FAIL'} waited update observes completed queue state`] });
results.push({ id: 'W3a', passed: waitFailureRow.rows[0]?.status === 'failed', evidence: [`${waitFailureRow.rows[0]?.status === 'failed' ? 'PASS' : 'FAIL'} waited add observes failed queue state`] });

const statusNamespace = run('E0', 'create status-audit namespace', ['namespace', 'create', STATUS_NAMESPACE, '--json'], 0, [check('creates status namespace', ({ json }) => json?.name === STATUS_NAMESPACE)]);
await seedQueueRows(STATUS_NAMESPACE, 2, 'pending');
await seedQueueRows(STATUS_NAMESPACE, 1, 'in_progress');
await seedQueueRows(STATUS_NAMESPACE, 1, 'failed');
await seedQueueRows(STATUS_NAMESPACE, 10, 'completed', true);
const statusColdCounts = await pool.query("SELECT status, COUNT(*)::int AS n FROM embedding_queue GROUP BY status");
const statusColdMap = Object.fromEntries(statusColdCounts.rows.map((row) => [row.status, row.n]));
const statusCold = run('E1', 'report embedding queue depth and cold-start ETA', ['embeddings', 'status', '--window', '1', '--json'], 0, [check('reports queue depth and cold-start ETA', ({ json }) => json?.depth?.pending === (statusColdMap.pending ?? 0) && json?.depth?.inProgress === (statusColdMap.in_progress ?? 0) && json?.depth?.failed === (statusColdMap.failed ?? 0) && json?.depth?.completed === (statusColdMap.completed ?? 0) && json?.throughputPerSecond === 0 && json?.etaSeconds === null)]);
const statusPositive = run('E2', 'report positive throughput and finite ETA after completed sample', ['embeddings', 'status', '--window', '7200', '--json'], 0, [check('reports positive throughput and ETA', ({ json }) => json?.throughputPerSecond > 0 && typeof json?.etaSeconds === 'number')]);
const statusRows = await pool.query("SELECT status, COUNT(*)::int AS n FROM embedding_queue WHERE namespace = $1 GROUP BY status", [STATUS_NAMESPACE]);
const statusCounts = Object.fromEntries(statusRows.rows.map((row) => [row.status, row.n]));
const statusDirect = statusCounts.pending === 2 && statusCounts.in_progress === 1 && statusCounts.failed === 1 && statusCounts.completed === 10;
const statusEmpty = run('E3', 'prove cold-start status has zero throughput and null ETA', ['embeddings', 'status', '--window', '1', '--json'], 0, [check('reports cold-start null ETA', ({ json }) => json?.throughputPerSecond === 0 && json?.etaSeconds === null)]);
invariants.EMBEDDINGS_STATUS_AND_ETA = statusNamespace.passed && statusCold.passed && statusPositive.passed && statusDirect && statusEmpty.passed;
results.push({ id: 'E1a', passed: statusDirect, evidence: [`${statusDirect ? 'PASS' : 'FAIL'} direct queue counts match status fixture`] });

const doctorNamespace = run('D0', 'create doctor-audit namespace', ['namespace', 'create', DOCTOR_NAMESPACE, '--json'], 0, [check('creates doctor namespace', ({ json }) => json?.name === DOCTOR_NAMESPACE)]);
await pool.query("UPDATE embedding_queue SET status = 'completed', completed_at = NOW(), claimed_by = NULL, claimed_at = NULL WHERE namespace LIKE 'semantic_%' AND status = 'pending'");
const noProviderEnv = { ...environment(), VDB_EMBEDDING_PROVIDER: '', VDB_EMBEDDING_MODEL: '' };
const doctorNoPending = run('D1', 'doctor with no provider and no pending queue rows', ['doctor', '--namespace', DOCTOR_NAMESPACE, '--json'], 0, [check('does not report an embedding-queue hard error without pending work', ({ json }) => json?.checks?.embeddingQueue?.status === 'ok' && json?.checks?.embeddingQueue?.status !== 'error')], { cwd: noProviderDirectory, env: noProviderEnv });
await seedQueueRows(DOCTOR_NAMESPACE, 1, 'pending');
const doctorConfigured = run('D2', 'doctor with configured provider and pending queue row', ['doctor', '--namespace', DOCTOR_NAMESPACE, '--json'], 0, [check('does not hard-fail configured backlog', ({ json }) => json?.checks?.embeddingQueue?.status === 'ok' && json?.ok === true)]);
const doctorHardError = run('D3', 'doctor with no provider and pending queue row', ['doctor', '--namespace', DOCTOR_NAMESPACE, '--json'], 0, [check('reports queue hard error and status pointer', ({ json }) => json?.ok === false && json?.checks?.embeddingQueue?.status === 'error' && json?.checks?.embeddingQueue?.message?.includes('vector embeddings status'))], { cwd: noProviderDirectory, env: noProviderEnv });
const doctorPending = await pool.query("SELECT status FROM embedding_queue WHERE namespace = $1", [DOCTOR_NAMESPACE]);
invariants.DOCTOR_EMBEDDING_QUEUE_HARD_ERROR = doctorNamespace.passed && doctorNoPending.passed && doctorConfigured.passed && doctorHardError.passed && doctorPending.rows.length === 1 && doctorPending.rows[0].status === 'pending';
results.push({ id: 'D3a', passed: doctorPending.rows.length === 1 && doctorPending.rows[0].status === 'pending', evidence: [`${doctorPending.rows.length === 1 && doctorPending.rows[0].status === 'pending' ? 'PASS' : 'FAIL'} doctor leaves pending queue row unchanged`] });

const teardown = run('T1', 'tear down audit namespace', ['namespace', 'delete', NAMESPACE, '--force', '--json'], 0, [check('deletes generated namespace', ({ json }) => json?.name === NAMESPACE && json?.deleted === true)]);
const teardownOther = run('T1a', 'tear down competing namespace', ['namespace', 'delete', OTHER_NAMESPACE, '--force', '--json'], 0, [check('deletes competing namespace', ({ json }) => json?.name === OTHER_NAMESPACE && json?.deleted === true)]);
for (const namespaceName of [WAIT_NAMESPACE, STATUS_NAMESPACE, DOCTOR_NAMESPACE]) run(`T-${namespaceName.split('_')[1]}`, `tear down ${namespaceName}`, ['namespace', 'delete', namespaceName, '--force', '--json'], 0, [check('deletes generated namespace', ({ json }) => json?.name === namespaceName && json?.deleted === true)]);
const verify = run('T2', 'verify audit namespaces are absent', ['namespace', 'list', '--json'], 0, [check('does not list generated namespaces', ({ json }) => !json?.namespaces?.some((entry) => [NAMESPACE, OTHER_NAMESPACE, WAIT_NAMESPACE, STATUS_NAMESPACE, DOCTOR_NAMESPACE].includes(entry.name)))]);
cleanupRegistered = false;
invariants.FIXTURES_ARE_TORN_DOWN = teardown.passed && teardownOther.passed && verify.passed;

console.log(`\n${'='.repeat(100)}\nAudit summary`);
for (const result of results) console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.evidence.join(' | ')}`);
for (const [name, proven] of Object.entries(invariants)) console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${name}`);
const success = results.every((result) => result.passed) && Object.values(invariants).every(Boolean);
console.log(success ? 'Semantic search audit PASS' : 'Semantic search audit FAIL');
await cleanup();
if (STRICT && !success) process.exitCode = 1;
}