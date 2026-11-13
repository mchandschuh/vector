#!/usr/bin/env node
import { auditDatabaseArgs, auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
const databaseArgs = auditDatabaseArgs(auditDatabase);

/** Fresh-process P3-24 audit for explicit bitemporal interval boundaries. */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { startManagedVectorServer } from './support/managed_vector_server.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const CLI = join(ROOT, 'src', 'cli', 'main.ts');
const STRICT = process.argv.includes('--strict');
const namespace = `p324interval${Date.now().toString(36)}`;
const steps = [];
const managedServer = await startManagedVectorServer({ database: auditDatabase });
process.once('exit', () => managedServer.stop());
process.once('SIGTERM', () => { managedServer.stop(); process.exit(143); });
const invariants = {
  TEMPORAL_INTERVAL_BOUNDARIES_ARE_EXPLICIT_AND_ORDERED: ['H1', 'B1', 'B2', 'B3'],
  TEMPORAL_INTERVAL_REJECTION_IS_NON_PERSISTENT: ['N1', 'N2'],
  TEMPORAL_INTERVAL_FIXTURES_ARE_TORN_DOWN: ['T1', 'T2'],
};

function parse(text) { try { return JSON.parse(text.trim()); } catch { return undefined; } }
function run(id, title, purpose, args, expectedExit, assertions) {
  const result = spawnSync(TSX, [CLI, ...args, ...databaseArgs], { cwd: ROOT, encoding: 'utf8' });
  const stdout = result.stdout ?? ''; const stderr = result.stderr ?? '';
  const exit = typeof result.status === 'number' ? result.status : 1;
  const parsed = parse(stdout) ?? parse(stderr);
  let passed = exit === expectedExit;
  console.log(`\n${'-'.repeat(110)}\nSTEP ${id} — ${title}\nPurpose: ${purpose}`);
  console.log(`User-facing command: vector ${args.map(JSON.stringify).join(' ')}`);
  console.log(`Process invocation: ${TSX} ${CLI} ${args.map(JSON.stringify).join(' ')}`);
  console.log(`--- STDOUT ---\n${stdout.trim() || '(empty)'}\n--- STDERR ---\n${stderr.trim() || '(empty)'}\n--- EXIT ---\n${exit}`);
  console.log(`${passed ? 'PASS' : 'FAIL'} exit: expected ${expectedExit}; received ${exit}`);
  for (const [label, assertion] of assertions) { const ok = assertion({ parsed, stdout, stderr }); passed &&= ok; console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`); }
  steps.push({ id, passed });
  return { parsed, passed };
}

function temporalRead(id, validAt, assertion) {
  return run(id, 'Read canonical interval cut', 'Public canonical query proves the bounded valid-time membership result.', ['temporal', 'relationships', '--namespace', namespace, '--valid-at', validAt, '--json'], 0, [
    ['returns the expected bounded membership result', assertion],
  ]);
}

console.log(`${'='.repeat(110)}\nTemporal Interval Audit\n${'='.repeat(110)}`);
console.log(`Repository: ${ROOT}\nMode: ${STRICT ? 'strict' : 'default'}\nNamespace: ${namespace}`);
console.log('Scope: public correction writes and canonical reads prove explicit [from,to) valid intervals; focused PostgreSQL integration separately proves both revision-store constraints and injected-core-clock ownership.');
console.log('Non-goals: correction history/CAS, pagination determinism, watermark ordering, portability, and module policy behavior remain separate P3-24 work.');
for (const [id, required] of Object.entries(invariants)) console.log(`INVARIANT ${id} requires ${required.join(', ')}`);

try {
  run('H1', 'Create isolated interval namespace', 'Fixture isolation for public temporal writes.', ['namespace', 'create', namespace, '--json'], 0, [
    ['returns generated namespace', ({ parsed }) => parsed?.name === namespace],
  ]);
  for (const logicalId of ['source', 'target']) run(`S-${logicalId}`, 'Create interval fixture record', 'Create exact endpoint records through the public CLI.', ['add', '--namespace', namespace, '--logical-id', logicalId, '--type', 'note', '--title', logicalId, '--content', logicalId, '--metadata', '{"note_time":"2026-08-13T00:00:00Z"}', '--json'], 0, [
    ['returns requested logical ID', ({ parsed }) => parsed?.logicalId === logicalId],
  ]);
  run('S-definition', 'Install always-carry definition', 'Create public governed relationship definition.', ['relationship', 'definition', 'install', '--namespace', namespace, '--definition', JSON.stringify({ logicalId: 'interval-policy', predicate: 'intervalRelated', category: 'logical', carryPolicy: 'always', ownerModuleId: 'p324interval', ownerModuleVersion: '1' }), '--json'], 0, [
    ['installs definition', ({ parsed }) => parsed?.outcome === 'installed'],
  ]);
  run('S-relationship', 'Create governed relationship', 'Create the segment to correct through the public route.', ['relate', 'source', 'target', '--namespace', namespace, '--type', 'intervalRelated', '--category', 'logical', '--json'], 0, [
    ['returns a policy receipt', ({ parsed }) => parsed?.receipt?.effectiveCarryPolicy?.effectivePolicy === 'always'],
  ]);
  const initial = run('S-read', 'Read initial temporal segment', 'Obtain exact public segment and effective revision identities.', ['temporal', 'relationships', '--namespace', namespace, '--limit', '10', '--json'], 0, [
    ['returns interval fixture segment', ({ parsed }) => parsed?.success === true && parsed?.result?.relationships?.some((row) => row.predicate === 'intervalRelated')],
  ]);
  const row = initial.parsed?.result?.relationships?.find((entry) => entry.predicate === 'intervalRelated');
  const from = '2026-01-01T00:00:00Z'; const to = '2026-02-01T00:00:00Z';
  const correction = run('B1', 'Correct with explicit bounded valid interval', 'Append the current revision with a public [from,to) valid interval and a core-issued recorded cut.', ['temporal', 'relationship', 'correct', row?.segmentId ?? 'missing', '--namespace', namespace, '--if-revision', row?.effectiveRevisionId ?? 'missing', '--valid-from', from, '--valid-to', to, '--reason', 'bounded-interval', '--json'], 0, [
    ['returns exact predecessor and core-issued recordedAt', ({ parsed }) => parsed?.success === true && parsed?.result?.expectedRevisionId === row?.effectiveRevisionId && typeof parsed?.result?.recordedAt === 'string'],
  ]);
  temporalRead('B2', from, ({ parsed }) => parsed?.success === true && parsed?.result?.relationships?.some((entry) => entry.segmentId === row?.segmentId && entry.effectiveRevisionId === correction.parsed?.result?.revisionId));
  temporalRead('B3', to, ({ parsed }) => parsed?.success === true && !parsed?.result?.relationships?.some((entry) => entry.segmentId === row?.segmentId));
  const before = run('N1-before', 'Capture state before reversed interval', 'Read exact revision and source sequence for no-write recovery comparison.', ['temporal', 'relationships', '--namespace', namespace, '--limit', '10', '--json'], 0, [
    ['returns current bounded revision', ({ parsed }) => parsed?.result?.relationships?.some((entry) => entry.segmentId === row?.segmentId && entry.effectiveRevisionId === correction.parsed?.result?.revisionId)],
  ]);
  const rejected = run('N1', 'Reject reversed public valid interval', 'A reversed interval must fail before a correction revision or event is persisted.', ['temporal', 'relationship', 'correct', row?.segmentId ?? 'missing', '--namespace', namespace, '--if-revision', correction.parsed?.result?.revisionId ?? 'missing', '--valid-from', to, '--valid-to', from, '--json'], 1, [
    ['returns TEMPORAL_SCOPE_INVALID', ({ parsed }) => parsed?.success === false && parsed?.error?.code === 'TEMPORAL_SCOPE_INVALID'],
  ]);
  const after = run('N2', 'Read after rejected interval', 'No-write recovery: effective revision and canonical source sequence remain unchanged.', ['temporal', 'relationships', '--namespace', namespace, '--limit', '10', '--json'], 0, [
    ['preserves revision and source sequence', ({ parsed }) => parsed?.result?.sourceSequence === before.parsed?.result?.sourceSequence && parsed?.result?.relationships?.some((entry) => entry.segmentId === row?.segmentId && entry.effectiveRevisionId === correction.parsed?.result?.revisionId)],
  ]);
  console.log(`${rejected.passed && after.passed ? 'PASS' : 'FAIL'} N2: rejected interval left canonical state unchanged`);
} finally {
  run('T1', 'Delete isolated interval namespace', 'Remove all audit-created durable state.', ['namespace', 'delete', namespace, '--force', '--json'], 0, [
    ['confirms namespace deletion', ({ parsed }) => parsed?.deleted === true],
  ]);
  run('T2', 'Prove interval namespace absence', 'Final fixture-leak check.', ['namespace', 'list', '--json'], 0, [
    ['generated namespace is absent', ({ parsed }) => Array.isArray(parsed?.namespaces) && !parsed.namespaces.some((entry) => entry.name === namespace)],
  ]);
}

console.log(`\n${'='.repeat(110)}\nAudit Summary\n${'='.repeat(110)}`);
let proven = true;
for (const step of steps) console.log(`${step.passed ? 'PASS' : 'FAIL'} ${step.id}`);
for (const [id, required] of Object.entries(invariants)) { const pass = required.every((stepId) => steps.some((step) => step.id === stepId && step.passed)); console.log(`${pass ? 'PROVEN' : 'NOT PROVEN'} ${id} [${required.join(', ')}]`); proven &&= pass; }
managedServer.stop();
if (STRICT && (!proven || steps.some((step) => !step.passed))) process.exit(1);