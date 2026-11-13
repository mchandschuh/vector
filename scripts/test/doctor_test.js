#!/usr/bin/env node
import { auditDatabaseArgs, auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
const databaseArgs = auditDatabaseArgs(auditDatabase);

/** Verbose end-to-end audit for the read-only `vector doctor` command. */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { startManagedVectorServer } from './support/managed_vector_server.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const CLI = join(ROOT, 'src', 'cli', 'main.ts');
const STRICT = process.argv.includes('--strict');
const MISSING_NAMESPACE = `doctor_missing_${Date.now()}`;
const audit = [];
const managedServer = await startManagedVectorServer({ database: auditDatabase });
process.once('exit', () => managedServer.stop());
process.once('SIGTERM', () => { managedServer.stop(); process.exit(143); });

const invariants = {
  HELP_DOCUMENTS_DOCTOR: { description: 'Doctor help identifies the command and its namespace-aware usage.', required: ['H1'] },
  DOCTOR_REPORTS_REQUIRED_DIAGNOSTICS: { description: 'Doctor reports config/database/migration/module/assertion/temporal checks and temporal operational posture with structured details.', required: ['B2'] },
  DOCTOR_IS_READ_ONLY: { description: 'Doctor does not create a requested missing namespace or otherwise mutate namespace state.', required: ['B3', 'B4'] },
  ASSERT_HEALTHY_IS_AUTOMATION_SAFE: { description: 'Assert-healthy preserves JSON diagnostics while returning non-zero for required failures.', required: ['B5'] },
};

function parseJson(output) {
  for (let index = output.indexOf('{'); index >= 0; index = output.indexOf('{', index + 1)) {
    try { return JSON.parse(output.slice(index).trim()); } catch { /* Try the next JSON start. */ }
  }
  return undefined;
}

function run(id, title, args, expectedExit, checks) {
  console.log(`\n${'-'.repeat(110)}\nSTEP ${id}: ${title}`);
  console.log(`User-facing command: vector ${args.map((arg) => JSON.stringify(arg)).join(' ')}`);
  console.log(`Process invocation: ${TSX} ${CLI} ${args.map((arg) => JSON.stringify(arg)).join(' ')}`);
  const result = spawnSync(TSX, [CLI, ...args, ...databaseArgs], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0' } });
  const stdout = result.stdout ?? '';
  const stderr = result.stderr ?? '';
  const exitCode = typeof result.status === 'number' ? result.status : 1;
  const parsed = parseJson(stdout) ?? parseJson(stderr);
  console.log(`--- STDOUT ---\n${stdout.trim() || '(empty)'}\n--- STDERR ---\n${stderr.trim() || '(empty)'}\n--- EXIT CODE ---\n${exitCode}`);
  let passed = exitCode === expectedExit;
  const results = [`${passed ? 'PASS' : 'FAIL'} exit ${exitCode} (expected ${expectedExit})`];
  for (const [label, predicate] of checks) {
    const checkPassed = predicate({ stdout, stderr, parsed });
    results.push(`${checkPassed ? 'PASS' : 'FAIL'} ${label}`);
    passed &&= checkPassed;
  }
  results.forEach((line) => console.log(line));
  audit.push({ id, passed, results });
}

console.log(`${'='.repeat(110)}\nDoctor Audit Runtime Context\n${'='.repeat(110)}`);
console.log(`Repository: ${ROOT}\nMode: ${STRICT ? 'strict' : 'report'}\nMissing-namespace control: ${MISSING_NAMESPACE}`);
console.log('\nInvariants:');
for (const [id, invariant] of Object.entries(invariants)) console.log(`- ${id}: ${invariant.description}`);

run('H1', 'Doctor help', ['doctor', '--help'], 0, [
  ['identifies the doctor command', ({ stdout, stderr }) => `${stdout}\n${stderr}`.includes('vector doctor')],
  ['documents namespace selection', ({ stdout, stderr }) => `${stdout}\n${stderr}`.includes('--namespace')],
  ['documents automation-safe health assertion', ({ stdout, stderr }) => `${stdout}\n${stderr}`.includes('--assert-healthy')],
]);
run('B1', 'Capture current namespace list', ['namespace', 'list', '--json'], 0, [
  ['returns a namespace list', ({ parsed }) => Array.isArray(parsed?.namespaces)],
]);
run('B2', 'Run doctor against the active namespace', ['doctor', '--json'], 0, [
  ['returns all required check categories', ({ parsed }) => ['config', 'database', 'pgvector', 'migrations', 'moduleInfrastructure', 'assertionInfrastructure', 'temporalInfrastructure', 'temporalOperational', 'moduleRuntime', 'namespace', 'embeddings', 'embeddingQueue'].every((name) => ['ok', 'warning', 'error'].includes(parsed?.checks?.[name]?.status))],
  ['returns health and readiness booleans', ({ parsed }) => typeof parsed?.ok === 'boolean' && typeof parsed?.embeddingsReady === 'boolean' && typeof parsed?.health?.extensions?.vector === 'boolean'],
  ['returns temporal operational structure', ({ parsed }) => typeof parsed?.checks?.temporalOperational?.details?.maxCanonicalSourceSequence === 'number' && typeof parsed?.checks?.temporalOperational?.details?.pendingWork === 'number' && typeof parsed?.checks?.temporalOperational?.details?.openBackfillRepairs === 'number'],
]);
run('B3', 'Run doctor against an absent namespace', ['doctor', '--namespace', MISSING_NAMESPACE, '--json'], 0, [
  ['reports the missing namespace as a diagnostic failure', ({ parsed }) => parsed?.ok === false && parsed?.checks?.namespace?.status === 'error' && parsed?.checks?.namespace?.details?.namespace === MISSING_NAMESPACE],
]);
run('B4', 'Verify doctor did not create the absent namespace', ['namespace', 'list', '--json'], 0, [
  ['missing namespace remains absent', ({ parsed }) => Array.isArray(parsed?.namespaces) && !parsed.namespaces.some((entry) => entry.name === MISSING_NAMESPACE)],
]);
run('B5', 'Assert health for an absent namespace', ['doctor', '--namespace', MISSING_NAMESPACE, '--assert-healthy', '--json'], 1, [
  ['retains structured unhealthy diagnostics', ({ parsed }) => parsed?.ok === false && parsed?.checks?.namespace?.status === 'error' && parsed?.checks?.namespace?.details?.namespace === MISSING_NAMESPACE],
]);

console.log(`\n${'='.repeat(110)}\nAudit Summary\n${'='.repeat(110)}`);
for (const step of audit) console.log(`${step.passed ? 'PASS' : 'FAIL'} ${step.id}: ${step.results.join(' | ')}`);
let allProven = true;
for (const [id, invariant] of Object.entries(invariants)) {
  const proven = invariant.required.every((stepId) => audit.some((step) => step.id === stepId && step.passed));
  console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id}`);
  allProven &&= proven;
}
const failures = audit.filter((step) => !step.passed).length;
console.log(`Doctor audit ${failures === 0 && allProven ? 'PASS' : 'REPORT COMPLETE'}`);
managedServer.stop();
if (STRICT && (failures > 0 || !allProven)) process.exit(1);