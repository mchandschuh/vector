#!/usr/bin/env node
import { auditDatabaseArgs, auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
const databaseArgs = auditDatabaseArgs(auditDatabase);

/** PostgreSQL concurrency audit: unconditioned writes serialize; --if-version rejects stale writers. */
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { startManagedVectorServer } from './support/managed_vector_server.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const CLI = join(ROOT, 'src', 'cli', 'main.ts');
const STRICT = process.argv.includes('--strict');
const RUN_ID = `${Date.now()}_${process.pid}`;
const NAMESPACE = `writer_audit_${RUN_ID}`;
const LOGICAL_ID = `writer_target_${RUN_ID}`;
const STRESS_LOGICAL_ID = `writer_stress_${RUN_ID}`;
// Fresh CLI processes each run replay-safe startup work. Keep the operational
// audit bounded while still exceeding the original two-writer regression.
const STRESS_WRITERS = 3;
const STRESS_ROUNDS = 2;
const results = [];
const invariants = { CONCURRENT_UPDATES_SERIALIZE: false, CONCURRENT_STRESS_WRITES_SERIALIZE: false, EXACTLY_ONE_CURRENT_VERSION: false, OPTIMISTIC_CONCURRENCY_IS_ATOMIC: false, FIXTURES_ARE_TORN_DOWN: false };

function parse(text) { try { return JSON.parse(text.trim()); } catch { return undefined; } }
function check(label, predicate) { const fn = ({ json, stdout, stderr }) => predicate({ json, stdout, stderr }); fn.label = label; return fn; }
function quote(value) { return /^[A-Za-z0-9_./:-]+$/.test(value) ? value : JSON.stringify(value); }
// `init` is a storage bootstrap command and stays on the explicit local path; every other
// command, including each concurrent writer child, is routed through the managed Vector HTTP server.
function localPrefix(args) { return args[0] === 'init' ? ['--local'] : []; }
const managedServer = await startManagedVectorServer({ database: auditDatabase });
process.once('exit', () => managedServer.stop());
process.once('SIGTERM', () => { managedServer.stop(); process.exit(143); });

function run(id, purpose, args, expectedExit, checks) {
  console.log(`\n${'='.repeat(100)}\n${id}: ${purpose}\nUser command: vector ${args.map(quote).join(' ')}`);
  const execution = spawnSync(TSX, [CLI, ...localPrefix(args), ...args, ...databaseArgs], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0' } });
  const stdout = execution.stdout || ''; const stderr = execution.stderr || ''; const json = parse(stdout) ?? parse(stderr); const exit = execution.status ?? 1;
  console.log(`--- STDOUT ---\n${stdout || '(empty)'}--- STDERR ---\n${stderr || '(empty)'}--- EXIT ---\n${exit}`);
  let passed = exit === expectedExit; const evidence = [`${passed ? 'PASS' : 'FAIL'} exit ${exit} (expected ${expectedExit})`];
  for (const assertion of checks) { const ok = assertion({ json, stdout, stderr }); evidence.push(`${ok ? 'PASS' : 'FAIL'} ${assertion.label}`); passed &&= ok; }
  evidence.forEach((line) => console.log(`- ${line}`)); results.push({ id, passed, evidence }); return { passed, json, stdout, stderr };
}
function startUpdate(content, logicalId = LOGICAL_ID) {
  return new Promise((resolve) => {
    const child = spawn(TSX, [CLI, ...databaseArgs, 'update', logicalId, '--namespace', NAMESPACE, '--content', content, '--json'], { cwd: ROOT, env: { ...process.env, FORCE_COLOR: '0' } });
    let stdout = ''; let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; }); child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('close', (status) => resolve({ status: status ?? 1, stdout, stderr, json: parse(stdout) ?? parse(stderr), content }));
  });
}
function startConditionalUpdate(option, value, expectedVersion) {
  return new Promise((resolve) => {
    const child = spawn(TSX, [CLI, ...databaseArgs, 'update', LOGICAL_ID, '--namespace', NAMESPACE, option, value, '--if-version', String(expectedVersion), '--json'], { cwd: ROOT, env: { ...process.env, FORCE_COLOR: '0' } });
    let stdout = ''; let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; }); child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('close', (status) => resolve({ status: status ?? 1, stdout, stderr, json: parse(stdout) ?? parse(stderr), option, value }));
  });
}

console.log(`Concurrent writer audit; namespace=${NAMESPACE}; logicalId=${LOGICAL_ID}`);
run('B1', 'initialize database and constraints', ['init', '--json'], 0, [check('storage is healthy', ({ json }) => json?.health?.ok === true)]);
const createdNamespace = run('B2', 'create isolated namespace', ['namespace', 'create', NAMESPACE, '--json'], 0, [check('creates audit namespace', ({ json }) => json?.name === NAMESPACE)]);
run('B3', 'create writer target', ['add', '--namespace', NAMESPACE, '--type', 'decision', '--logical-id', LOGICAL_ID, '--title', 'Concurrent writer target', '--content', 'original writer target', '--json'], 0, [check('creates version one', ({ json }) => json?.version === 1)]);

console.log(`\n${'='.repeat(100)}\nB4: submit two updates concurrently`);
const [first, second] = await Promise.all([startUpdate('first simultaneous writer'), startUpdate('second simultaneous writer')]);
for (const outcome of [first, second]) console.log(`${outcome.content}: exit=${outcome.status}\n${outcome.stdout}${outcome.stderr}`);
const concurrentOk = first.status === 0 && second.status === 0 && [first.json?.version, second.json?.version].sort().join(',') === '2,3';
console.log(`- ${concurrentOk ? 'PASS' : 'FAIL'} both writes committed with sequential versions 2 and 3`);
results.push({ id: 'B4', passed: concurrentOk, evidence: [`${concurrentOk ? 'PASS' : 'FAIL'} two concurrent updates serialize into versions 2 and 3`] });

const history = run('B5', 'inspect complete version chain', ['history', LOGICAL_ID, '--namespace', NAMESPACE, '--json'], 0, [
  check('contains exactly versions 3, 2, and 1', ({ json }) => json?.versions?.map((version) => version.version).join(',') === '3,2,1'),
  check('contains exactly one current version', ({ json }) => json?.versions?.filter((version) => version.isCurrent).length === 1),
  check('only current version is active', ({ json }) => json?.versions?.filter((version) => version.status === 'active').length === 1),
]);
invariants.CONCURRENT_UPDATES_SERIALIZE = concurrentOk && history.passed;
invariants.EXACTLY_ONE_CURRENT_VERSION = history.passed;

console.log(`\n${'='.repeat(100)}\nB5S: repeat ${STRESS_ROUNDS} rounds of ${STRESS_WRITERS} concurrent non-CAS writers`);
run('B5S.0', 'create isolated high-contention writer target', ['add', '--namespace', NAMESPACE, '--type', 'decision', '--logical-id', STRESS_LOGICAL_ID, '--title', 'Concurrent stress target', '--content', 'stress original', '--json'], 0, [check('creates stress version one', ({ json }) => json?.version === 1)]);
const stressMarkers = [];
let stressPassed = true;
for (let round = 1; round <= STRESS_ROUNDS; round++) {
  const markers = Array.from({ length: STRESS_WRITERS }, (_, index) => `stress-${round}-${index + 1}`);
  stressMarkers.push(...markers);
  const outcomes = await Promise.all(markers.map((marker) => startUpdate(marker, STRESS_LOGICAL_ID)));
  const expectedVersions = Array.from({ length: STRESS_WRITERS }, (_, index) => (round - 1) * STRESS_WRITERS + index + 2).join(',');
  const roundPassed = outcomes.every((outcome) => outcome.status === 0 && outcome.json?.error === undefined)
    && outcomes.map((outcome) => outcome.json?.version).sort((a, b) => a - b).join(',') === expectedVersions
    && outcomes.every((outcome) => !/deadlock detected|UNKNOWN/.test(`${outcome.stdout}${outcome.stderr}`))
    && outcomes.every((outcome) => outcome.json?.error === undefined || (outcome.json?.error === 'CONCURRENT_MODIFICATION' && outcome.json?.message === 'The record was modified concurrently; retry the operation.'));
  console.log(`- ${roundPassed ? 'PASS' : 'FAIL'} stress round ${round}: all ${STRESS_WRITERS} submitted non-CAS writes committed sequentially without raw database errors`);
  results.push({ id: `B5S.${round}`, passed: roundPassed, evidence: [`${roundPassed ? 'PASS' : 'FAIL'} ${STRESS_WRITERS} concurrent non-CAS updates all committed`] });
  stressPassed &&= roundPassed;
}
const stressHistory = run('B5S.H', 'verify every stress write appears exactly once in immutable history', ['history', STRESS_LOGICAL_ID, '--namespace', NAMESPACE, '--json'], 0, [
  check('contains every submitted stress marker exactly once', ({ json }) => {
    const contents = json?.versions?.map((version) => version.content) ?? [];
    return contents.length === stressMarkers.length + 1 && stressMarkers.every((marker) => contents.filter((content) => content === marker).length === 1);
  }),
  check('contains exactly one current stress version', ({ json }) => json?.versions?.filter((version) => version.isCurrent).length === 1),
]);
invariants.CONCURRENT_STRESS_WRITES_SERIALIZE = stressPassed && stressHistory.passed;
invariants.EXACTLY_ONE_CURRENT_VERSION &&= stressHistory.passed;

const casRounds = 4;
let casRacePassed = true;
console.log(`\n${'='.repeat(100)}\nB6: repeat ${casRounds} same-version compare-and-swap races with disjoint partial updates`);
for (let round = 1; round <= casRounds; round++) {
  const before = run(`B6.${round}a`, `read version observed by both CAS writers in round ${round}`, ['get', LOGICAL_ID, '--namespace', NAMESPACE, '--json'], 0, [check('returns a current version', ({ json }) => Number.isInteger(json?.currentVersion))]);
  const expectedVersion = before.json?.currentVersion;
  const baselineTitle = before.json?.title;
  const baselineContent = before.json?.content;
  const title = `CAS title winner ${round}`;
  const content = `CAS content winner ${round}`;
  const outcomes = await Promise.all([
    startConditionalUpdate('--title', title, expectedVersion),
    startConditionalUpdate('--content', content, expectedVersion),
  ]);
  for (const outcome of outcomes) console.log(`${outcome.option}=${outcome.value}: exit=${outcome.status}\n${outcome.stdout}${outcome.stderr}`);
  const winners = outcomes.filter((outcome) => outcome.status === 0 && outcome.json?.version === expectedVersion + 1);
  const conflicts = outcomes.filter((outcome) => outcome.status === 1 && outcome.json?.error === 'VERSION_CONFLICT');
  const after = run(`B6.${round}b`, `inspect durable state after CAS race ${round}`, ['get', LOGICAL_ID, '--namespace', NAMESPACE, '--json'], 0, [
    check('exactly one disjoint partial update committed without reconstructing from a stale snapshot', ({ json }) =>
      json?.currentVersion === expectedVersion + 1 &&
      ((json.title === title && json.content === baselineContent) || (json.content === content && json.title === baselineTitle))),
  ]);
  const roundPassed = before.passed && winners.length === 1 && conflicts.length === 1 && after.passed;
  console.log(`- ${roundPassed ? 'PASS' : 'FAIL'} round ${round}: one commit, one VERSION_CONFLICT, and no stale-snapshot field overwrite`);
  results.push({ id: `B6.${round}`, passed: roundPassed, evidence: [`${roundPassed ? 'PASS' : 'FAIL'} same-version CAS race has exactly one winner and one conflict`] });
  casRacePassed &&= roundPassed;
}
const finalHistory = run('B7', 'verify every CAS race added exactly one immutable version', ['history', LOGICAL_ID, '--namespace', NAMESPACE, '--json'], 0, [
  check('contains exactly versions 7 through 1', ({ json }) => json?.versions?.map((version) => version.version).join(',') === '7,6,5,4,3,2,1'),
  check('contains exactly one current active version', ({ json }) => json?.versions?.filter((version) => version.isCurrent && version.status === 'active').length === 1),
]);
invariants.OPTIMISTIC_CONCURRENCY_IS_ATOMIC = casRacePassed && finalHistory.passed;

const teardown = run('T1', 'remove concurrency fixtures', ['namespace', 'delete', NAMESPACE, '--force', '--json'], 0, [check('deletes audit namespace', ({ json }) => json?.deleted === true)]);
const verify = run('T2', 'verify fixture teardown', ['namespace', 'list', '--json'], 0, [check('namespace is absent', ({ json }) => !json?.namespaces?.some((item) => item.name === NAMESPACE))]);
invariants.FIXTURES_ARE_TORN_DOWN = createdNamespace.passed && teardown.passed && verify.passed;

console.log(`\n${'='.repeat(100)}\nAudit summary`);
for (const result of results) console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.evidence.join(' | ')}`);
for (const [name, proven] of Object.entries(invariants)) console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${name}`);
const success = results.every((result) => result.passed) && Object.values(invariants).every(Boolean);
console.log(success ? 'Concurrent writer audit PASS' : 'Concurrent writer audit FAIL');
managedServer.stop();
if (STRICT && !success) process.exitCode = 1;