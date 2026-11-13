#!/usr/bin/env node
import { auditDatabaseArgs, auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
const databaseArgs = auditDatabaseArgs(auditDatabase);
/** Fresh-process golden pagination/cut audit for P3 temporal query determinism. */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { startManagedVectorServer } from './support/managed_vector_server.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const tsx = join(root, 'node_modules', '.bin', 'tsx');
const cli = join(root, 'src', 'cli', 'main.ts');
const strict = process.argv.includes('--strict');
const namespace = `p324query${Date.now().toString(36)}`;
const steps = [];
const managedServer = await startManagedVectorServer({ database: auditDatabase });
process.once('exit', () => managedServer.stop());
process.once('SIGTERM', () => { managedServer.stop(); process.exit(143); });
const invariants = {
  TEMPORAL_QUERY_PAGINATION_IS_DETERMINISTIC: ['H1', 'B1', 'B2', 'B3', 'B4'],
  TEMPORAL_QUERY_CURSOR_SCOPE_FAILS_CLOSED: ['N1', 'N2'],
  TEMPORAL_QUERY_FIXTURES_ARE_TORN_DOWN: ['T1', 'T2'],
};

function parse(text) { try { return JSON.parse(text.trim()); } catch { return undefined; } }
function run(id, title, purpose, args, expectedExit, checks) {
  const process = spawnSync(tsx, [cli, ...args, ...databaseArgs], { cwd: root, encoding: 'utf8' });
  const parsed = parse(process.stdout) ?? parse(process.stderr); const exit = typeof process.status === 'number' ? process.status : 1;
  let passed = exit === expectedExit;
  console.log(`\n${'-'.repeat(96)}\nSTEP ${id} — ${title}\nPurpose: ${purpose}\nUser-facing command: vector ${args.map(JSON.stringify).join(' ')}\nProcess invocation: ${tsx} ${cli} ${args.map(JSON.stringify).join(' ')}\n--- STDOUT ---\n${process.stdout.trim() || '(empty)'}\n--- STDERR ---\n${process.stderr.trim() || '(empty)'}\n--- EXIT ---\n${exit}`);
  for (const [label, check] of checks) { const ok = check(parsed, process); passed &&= ok; console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`); }
  console.log(`${passed ? 'PASS' : 'FAIL'} ${id}`); steps.push({ id, passed }); return { parsed, passed };
}
function identities(output) { return output?.result?.relationships?.map((row) => `${row.segmentId}:${row.effectiveRevisionId}`) ?? []; }
function read(args, id, title, purpose, checks) { return run(id, title, purpose, ['temporal', 'relationships', ...args, '--json'], 0, checks); }

console.log(`Temporal Query Determinism Audit\nRepository: ${root}\nMode: ${strict ? 'strict' : 'default'}\nNamespace: ${namespace}`);
console.log('Scope: fresh public CLI golden pagination, fixed valid/recorded cuts, bounded ordering, continuation receipt, and cursor mismatch rejection. Non-goals: projection lag semantics, owner availability, mutation concurrency, watermark ordering, portability, and SDLC overlays.');
for (const [id, required] of Object.entries(invariants)) console.log(`INVARIANT ${id} requires ${required.join(', ')}`);

try {
  run('H1', 'Discover public cursor option', 'Public help must expose bounded continuation.', ['temporal', 'relationships', '--help'], 0, [['shows --cursor', (_output, process) => process.stdout.includes('--cursor')]]);
  run('S1', 'Create isolated namespace', 'Fixture isolation.', ['namespace', 'create', namespace, '--json'], 0, [['creates namespace', (output) => output?.name === namespace]]);
  for (const logicalId of ['source', 'target']) run(`S-${logicalId}`, 'Create endpoint', 'Public temporal fixture endpoint.', ['add', '--namespace', namespace, '--logical-id', logicalId, '--type', 'note', '--title', logicalId, '--content', logicalId, '--json'], 0, [['returns logical ID', (output) => output?.logicalId === logicalId]]);
  for (const predicate of ['queryAlpha', 'queryBeta']) {
    run(`S-def-${predicate}`, 'Install carry policy', 'Create independent temporal segment policy.', ['relationship', 'definition', 'install', '--namespace', namespace, '--definition', JSON.stringify({ logicalId: `policy-${predicate}`, predicate, category: 'logical', carryPolicy: 'always', ownerModuleId: 'query-audit', ownerModuleVersion: '1.0.0' }), '--json'], 0, [['installs definition', (output) => output?.outcome === 'installed']]);
    run(`S-rel-${predicate}`, 'Create governed relationship', 'Create temporal segment through public route.', ['relate', 'source', 'target', '--namespace', namespace, '--type', predicate, '--category', 'logical', '--json'], 0, [['captures always policy', (output) => output?.receipt?.effectiveCarryPolicy?.effectivePolicy === 'always']]);
  }
  const created = read(['--namespace', namespace, '--limit', '10'], 'S-read', 'Read new temporal segments', 'Obtain exact segment/revision IDs for public valid-time corrections.', [['returns both fixture segments', (output) => identities(output).length === 2]]);
  for (const row of created.parsed?.result?.relationships ?? []) run(`S-correct-${row.segmentId}`, 'Correct segment to known valid time', 'Make each public fixture segment a member of the golden valid-time cut.', ['temporal', 'relationship', 'correct', row.segmentId, '--namespace', namespace, '--if-revision', row.effectiveRevisionId, '--valid-from', '2026-08-13T00:00:00Z', '--reason', 'golden-query-cut', '--json'], 0, [['appends correction', (output) => output?.success === true && typeof output?.result?.revisionId === 'string']]);
  const fixed = ['--namespace', namespace, '--valid-at', '2026-08-13T00:00:00Z', '--recorded-at', '2030-08-13T00:00:00Z', '--limit', '10'];
  const baseline = read(fixed, 'B1', 'Read golden named cut', 'Capture complete deterministic baseline and receipt.', [['returns two ordered rows and canonical receipt', (output) => identities(output).length === 2 && output?.result?.temporal?.validAt === '2026-08-13T00:00:00Z' && output?.result?.temporal?.recordedAt === '2030-08-13T00:00:00Z' && output?.result?.temporal?.declaredConsistency === 'canonical' && output?.result?.temporal?.actualConsistency === 'canonical' && /^(0|[1-9][0-9]*)$/.test(output?.result?.sourceSequence ?? '')]]);
  read(fixed, 'B2', 'Repeat golden named cut', 'Same named read must preserve order and receipt.', [['matches baseline order and receipt', (output) => JSON.stringify(identities(output)) === JSON.stringify(identities(baseline.parsed)) && output?.result?.sourceSequence === baseline.parsed?.result?.sourceSequence && JSON.stringify(output?.result?.temporal) === JSON.stringify(baseline.parsed?.result?.temporal)]]);
  const first = read(['--namespace', namespace, '--valid-at', '2026-08-13T00:00:00Z', '--recorded-at', '2030-08-13T00:00:00Z', '--limit', '1'], 'B3', 'Read first bounded page', 'One-row page yields opaque continuation.', [['returns one row and cursor', (output) => identities(output).length === 1 && typeof output?.result?.nextCursor === 'string']]);
  const cursor = first.parsed?.result?.nextCursor;
  read(['--namespace', namespace, '--cursor', cursor, '--limit', '1'], 'B4', 'Continue bounded page', 'Continuation inherits original cuts and completes baseline without duplication.', [['no duplicate/omission and stable receipt', (output) => JSON.stringify([...identities(first.parsed), ...identities(output)]) === JSON.stringify(identities(baseline.parsed)) && new Set([...identities(first.parsed), ...identities(output)]).size === 2 && JSON.stringify(output?.result?.temporal) === JSON.stringify(first.parsed?.result?.temporal)]]);
  run('N1', 'Reject changed-cut continuation', 'Cursor cannot silently change valid-time semantics.', ['temporal', 'relationships', '--namespace', namespace, '--cursor', cursor, '--valid-at', '2026-08-14T00:00:00Z', '--limit', '1', '--json'], 1, [['returns TEMPORAL_SCOPE_INVALID', (output) => output?.success === false && output?.error?.code === 'TEMPORAL_SCOPE_INVALID']]);
  read(fixed, 'N2', 'Read baseline after rejection', 'Changed cursor rejection has no effect on later named-cut reads.', [['baseline remains unchanged', (output) => JSON.stringify(identities(output)) === JSON.stringify(identities(baseline.parsed)) && output?.result?.sourceSequence === baseline.parsed?.result?.sourceSequence]]);
} catch (error) { console.error('AUDIT HARNESS ERROR', error); steps.push({ id: 'HARNESS', passed: false }); }
finally {
  run('T1', 'Delete fixture namespace', 'Remove audit state.', ['namespace', 'delete', namespace, '--force', '--json'], 0, [['deletes namespace', (output) => output?.deleted === true]]);
  run('T2', 'Prove fixture absence', 'Final namespace leak check.', ['namespace', 'list', '--json'], 0, [['namespace absent', (output) => Array.isArray(output?.namespaces) && !output.namespaces.some((item) => item.name === namespace)]]);
}
console.log('\nAudit Summary'); let proven = true;
for (const step of steps) console.log(`${step.passed ? 'PASS' : 'FAIL'} ${step.id}`);
for (const [id, required] of Object.entries(invariants)) { const pass = required.every((stepId) => steps.some((step) => step.id === stepId && step.passed)); console.log(`${pass ? 'PROVEN' : 'NOT PROVEN'} ${id} [${required.join(', ')}]`); proven &&= pass; }
managedServer.stop();
if (strict && (!proven || steps.some((step) => !step.passed))) process.exit(1);