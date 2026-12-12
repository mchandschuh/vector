#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { auditDatabaseArgs, auditDatabaseFromArgv } from '../auditConfiguration.js';
import { startManagedVectorServer } from './support/managed_vector_server.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CLI = join(ROOT, 'bin', 'vector.js');
const STRICT = process.argv.includes('--strict');
const auditDatabase = auditDatabaseFromArgv(process.argv);
const database = auditDatabaseArgs(auditDatabase);
const managedServer = await startManagedVectorServer({ database: auditDatabase });
process.once('exit', () => managedServer.stop());
process.once('SIGTERM', () => { managedServer.stop(); process.exit(143); });
const steps = new Map();
const invariants = {
  COMPILED_RECOMPUTE_HELP: { description: 'The compiled CLI exposes the recompute contract and all repair scopes.', requiredEvidence: ['H1'] },
  DRY_RUN_IS_OPERATOR_SAFE: { description: 'Compiled recompute dry-run reports without mutation and without credentials.', requiredEvidence: ['B1'] },
  RECOMPUTE_DISCOVERY_IS_COMPLETE: { description: 'A fresh compiled process registers recompute alongside the embedding family.', requiredEvidence: ['B2'] },
};

function parseJson(text) {
  try { return JSON.parse(text.trim()); } catch { return undefined; }
}

function run(id, title, args, expectedExit, checks, proves) {
  const invocation = [CLI, ...args, ...database];
  const redactedInvocation = invocation.map((argument, index) => argument === '--db-password' ? argument : invocation[index - 1] === '--db-password' ? '[redacted]' : argument);
  const result = spawnSync(process.execPath, invocation, { cwd: ROOT, encoding: 'utf8' });
  const stdout = result.stdout ?? '';
  const stderr = result.stderr ?? '';
  const exit = typeof result.status === 'number' ? result.status : 1;
  const parsed = parseJson(stdout) ?? parseJson(stderr);
  console.log(`\n${'-'.repeat(110)}\nSTEP ${id}: ${title}`);
  console.log(`User-facing command: vector ${args.map(JSON.stringify).join(' ')}`);
  console.log(`Process invocation: ${process.execPath} ${redactedInvocation.map(JSON.stringify).join(' ')}`);
  console.log(`--- STDOUT ---\n${stdout.trim() || '(empty)'}\n--- STDERR ---\n${stderr.trim() || '(empty)'}\n--- EXIT ---\n${exit}`);
  let passed = exit === expectedExit;
  const evidence = [`${passed ? 'PASS' : 'FAIL'} exit ${exit} (expected ${expectedExit})`];
  for (const [label, check] of checks) {
    const checkPassed = check({ stdout, stderr, parsed });
    evidence.push(`${checkPassed ? 'PASS' : 'FAIL'} ${label}`);
    passed &&= checkPassed;
  }
  evidence.forEach((line) => console.log(line));
  steps.set(id, { passed, evidence, proves });
}

console.log(`${'='.repeat(110)}\nB0030 recompute operator audit\n${'='.repeat(110)}`);
console.log('Positive scope: compiled command discovery/help and provider-free dry-run against PostgreSQL.');
console.log('Non-goal: this audit does not make a live provider request or substitute for the fake-provider PostgreSQL completion owner.');

run('H1', 'compiled recompute help exposes repair scopes and bounded processing', ['embeddings', 'recompute', '--help'], 0, [
  ['identifies the recompute command', ({ stdout }) => stdout.includes('vector embeddings recompute')],
  ['documents namespace scope', ({ stdout }) => stdout.includes('--namespace')],
  ['documents all-record scope', ({ stdout }) => stdout.includes('--all-records')],
  ['documents all-version scope', ({ stdout }) => stdout.includes('--all-record-versions')],
  ['documents dry-run and bounded processing', ({ stdout }) => stdout.includes('--dry-run') && stdout.includes('--max-records')],
], ['COMPILED_RECOMPUTE_HELP']);

const namespace = `b0030_audit_${Date.now()}_${process.pid}`;
run('B1', 'compiled recompute dry-run is read-only and secret-free', ['embeddings', 'recompute', '--dry-run', '--namespace', namespace, '--json'], 0, [
  ['returns a dry-run result', ({ parsed }) => parsed?.dryRun === true && parsed?.requeued === 0 && parsed?.processed === 0],
  ['does not expose the database password', ({ stdout, stderr }) => !stdout.includes(database[database.indexOf('--db-password') + 1]) && !stderr.includes(database[database.indexOf('--db-password') + 1])],
], ['DRY_RUN_IS_OPERATOR_SAFE']);

run('B2', 'fresh compiled registry includes recompute', ['command', 'list', '--prefix', 'embeddings', '--json'], 0, [
  ['lists recompute in the embedding family', ({ parsed }) => parsed?.commands?.some((command) => command.name === 'embeddings recompute')],
], ['RECOMPUTE_DISCOVERY_IS_COMPLETE']);

for (const invariant of Object.values(invariants)) {
  invariant.proven = invariant.requiredEvidence.every((id) => steps.get(id)?.passed);
}
console.log(`\n${'='.repeat(110)}\nAudit summary\n${'='.repeat(110)}`);
for (const [id, result] of steps) console.log(`${result.passed ? 'PASS' : 'FAIL'} ${id}: ${result.evidence.join(' | ')}`);
let success = true;
for (const [name, invariant] of Object.entries(invariants)) {
  console.log(`${invariant.proven ? 'PROVEN' : 'NOT PROVEN'} ${name} [${invariant.requiredEvidence.join(', ')}]`);
  success &&= invariant.proven;
}
managedServer.stop();
if (STRICT && (!success || [...steps.values()].some((result) => !result.passed))) process.exit(1);