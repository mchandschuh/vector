#!/usr/bin/env node
import { auditDatabaseArgs, auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
const databaseArgs = auditDatabaseArgs(auditDatabase);

/** Strict operator audit for generic temporal command routing/help/error contracts. */
import { existsSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { startManagedVectorServer } from './support/managed_vector_server.mjs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const CLI = join(ROOT, 'src', 'cli', 'main.ts');
const STRICT = process.argv.includes('--strict');
const steps = [];
const managedServer = await startManagedVectorServer({ database: auditDatabase });
process.once('exit', () => managedServer.stop());
process.once('SIGTERM', () => { managedServer.stop(); process.exit(143); });

const invariants = {
  HELP_SURFACES_TEMPORAL_FAMILY: ['H1', 'H2', 'H3'],
  TEMPORAL_READ_ROUTE_IS_EXECUTABLE: ['B1', 'B2'],
  TEMPORAL_WRITE_ROUTES_FAIL_CLOSED: ['B3', 'B6'],
  TEMPORAL_READ_DIFF_AND_PROJECTION_ROUTES_ARE_EXECUTABLE: ['B4', 'B5', 'B7'],
  COMMAND_FILE_RETAINS_TEMPORAL_FAILURE_ENVELOPE: ['B6'],
  DEFINITION_CARRY_POLICY_IS_RECOGNIZED: ['D1', 'D2', 'D3'],
  COMMAND_ROUTING_FIXTURES_ARE_TORN_DOWN: ['T1', 'T2'],
};

function parseJson(text) {
  try {
    return JSON.parse(text.trim());
  } catch {
    return undefined;
  }
}

function run(id, args, expectedExit, assertions) {
  console.log(`\n${'-'.repeat(110)}\nSTEP ${id}`);
  console.log(`User-facing command: vector ${args.map(JSON.stringify).join(' ')}`);
  console.log(`Process invocation: ${TSX} ${CLI} ${args.map(JSON.stringify).join(' ')}`);
  const result = spawnSync(TSX, [CLI, ...args, ...databaseArgs], { cwd: ROOT, encoding: 'utf8' });
  const stdout = result.stdout ?? '';
  const stderr = result.stderr ?? '';
  const exit = typeof result.status === 'number' ? result.status : 1;
  const parsed = parseJson(stdout) ?? parseJson(stderr);
  console.log(`--- STDOUT ---\n${stdout.trim() || '(empty)'}\n--- STDERR ---\n${stderr.trim() || '(empty)'}\n--- EXIT ---\n${exit}`);
  let passed = exit === expectedExit;
  const evidence = [`${passed ? 'PASS' : 'FAIL'} exit ${exit} (expected ${expectedExit})`];
  for (const [label, assertion] of assertions) {
    const assertionPassed = assertion({ stdout, stderr, parsed });
    evidence.push(`${assertionPassed ? 'PASS' : 'FAIL'} ${label}`);
    passed &&= assertionPassed;
  }
  evidence.forEach((line) => console.log(line));
  steps.push({ id, passed, evidence });
}

console.log(`${'='.repeat(110)}\nTemporal Command Routing Audit\n${'='.repeat(110)}`);
console.log(`Repository: ${ROOT}\nMode: ${STRICT ? 'strict' : 'report'}`);
for (const [name, required] of Object.entries(invariants)) {
  console.log(`- ${name}: requires ${required.join(', ')}`);
}

run('H1', ['temporal', '--help'], 0, [
  ['identifies temporal family command', ({ stdout }) => stdout.includes('vector temporal <subcommand>')],
]);

run('H2', ['temporal', 'relationships', '--help'], 0, [
  ['documents consistency option', ({ stdout }) => stdout.includes('--consistency')],
  ['documents expected watermark option', ({ stdout }) => stdout.includes('--expected-watermark')],
  ['documents indeterminate option', ({ stdout }) => stdout.includes('--include-indeterminate')],
]);

run('H3', ['temporal', 'relationship', 'close', '--help'], 0, [
  ['identifies close route', ({ stdout }) => stdout.includes('vector temporal relationship close <segment-id>')],
]);

run('B1', ['temporal', 'relationships', '--valid-at', '2026-01-01T00:00:00Z', '--limit', '1', '--json'], 0, [
  ['returns a temporal success envelope', ({ parsed }) => parsed?.success === true && parsed?.action === 'relationships'],
  ['returns declared and actual consistency receipts', ({ parsed }) => typeof parsed?.result?.temporal?.declaredConsistency === 'string' && typeof parsed?.result?.temporal?.actualConsistency === 'string'],
]);

run('B2', ['temporal', 'relationships', '--recorded-at', '2026-01-01T00:00:00Z', '--json'], 1, [
  ['fails malformed temporal scope with stable code', ({ parsed }) => parsed?.success === false && parsed?.error?.code === 'TEMPORAL_SCOPE_INVALID'],
]);

run('B3', ['temporal', 'relationship', 'close', 'seg_demo', '--json'], 1, [
  ['fails closed with route unavailable envelope', ({ parsed }) => parsed?.success === false && parsed?.error?.code === 'TEMPORAL_ROUTE_UNAVAILABLE'],
]);

run('B4', ['temporal', 'diff', 'left', 'right', '--json'], 0, [
  ['diff route returns a bounded structural receipt', ({ parsed }) => parsed?.success === true && parsed?.action === 'diff' && Array.isArray(parsed?.result?.diff?.added) && parsed?.result?.receipt?.sourceWatermark?.sourceSequence === '0'],
]);

run('B5', ['temporal', 'projection', 'verify', '--json'], 0, [
  ['projection verify returns canonical and projection watermark receipt', ({ parsed }) => parsed?.success === true && parsed?.action === 'projection verify' && parsed?.result?.canonicalWatermark?.sourceSequence === '0' && parsed?.result?.projectionWatermark?.sourceSequence === '0'],
]);

const commandFileDir = mkdtempSync(join(tmpdir(), 'vector-temporal-routing-'));
const commandFilePath = join(commandFileDir, 'commands.json');
writeFileSync(commandFilePath, JSON.stringify([
  {
    command: 'temporal relationship close',
    args: {
      segmentId: 'seg_from_file',
    },
  },
]));

run('B6', ['--command-file', commandFilePath, '--json'], 1, [
  ['command-file output preserves temporal failure envelope', ({ parsed }) => parsed?.action === 'command-file' && Array.isArray(parsed?.results) && parsed.results[0]?.result?.success === false && parsed.results[0]?.result?.error?.code === 'TEMPORAL_ROUTE_UNAVAILABLE'],
]);

rmSync(commandFileDir, { recursive: true, force: true });
const teardownRemoved = !existsSync(commandFileDir);
const teardownAbsence = teardownRemoved && !existsSync(commandFilePath);
for (const [id, passed, label] of [
  ['T1', teardownRemoved, 'removes the isolated command-file fixture directory'],
  ['T2', teardownAbsence, 'confirms command-file fixture directory and file are absent'],
]) {
  const evidence = [`${passed ? 'PASS' : 'FAIL'} ${label}`];
  console.log(`\nSTEP ${id}\n${evidence[0]}`);
  steps.push({ id, passed, evidence });
}

run('B7', ['temporal', 'projection', 'rebuild', '--dry-run', '--json'], 0, [
  ['dry-run rebuild returns no-mutation preview receipt', ({ parsed }) => parsed?.success === true && parsed?.action === 'projection rebuild' && parsed?.result?.dryRun === true && parsed?.result?.projectionName === 'temporal-read-model'],
]);

const policyNamespace = `temporal-routing-policy-${process.pid}`;
run('D1', ['namespace', 'create', policyNamespace, '--json'], 0, [
  ['creates an isolated policy fixture namespace', ({ parsed }) => parsed?.name === policyNamespace],
]);
run('D2', ['relationship', 'definition', 'install', '--namespace', policyNamespace, '--definition', JSON.stringify({ logicalId: 'policy-always', predicate: 'routes', category: 'logical', carryPolicy: 'always', ownerModuleId: 'audit', ownerModuleVersion: '1' }), '--json'], 0, [
  ['accepts a recognized policy definition', ({ parsed }) => parsed?.logicalId === 'policy-always' && parsed?.outcome === 'installed'],
]);
run('D3', ['relationship', 'definition', 'install', '--namespace', policyNamespace, '--definition', JSON.stringify({ logicalId: 'policy-invalid', predicate: 'rejects', category: 'logical', carryPolicy: 'invented', ownerModuleId: 'audit', ownerModuleVersion: '1' }), '--json'], 1, [
  ['rejects an unrecognized policy with its stable issue code', ({ parsed }) => parsed?.error === 'DEFINITION_INVALID' && parsed?.details?.issues?.some((issue) => issue?.code === 'INVALID_CARRY_POLICY')],
]);
run('T3', ['namespace', 'delete', policyNamespace, '--force', '--json'], 0, [
  ['removes the isolated policy fixture namespace', ({ parsed }) => parsed?.name === policyNamespace && parsed?.deleted === true],
]);

console.log(`\n${'='.repeat(110)}\nAudit Summary\n${'='.repeat(110)}`);
let proven = true;
for (const step of steps) {
  console.log(`${step.passed ? 'PASS' : 'FAIL'} ${step.id}: ${step.evidence.join(' | ')}`);
}
for (const [name, required] of Object.entries(invariants)) {
  const established = required.every((id) => steps.some((step) => step.id === id && step.passed));
  console.log(`${established ? 'PROVEN' : 'NOT PROVEN'} ${name}`);
  proven &&= established;
}
managedServer.stop();
if (STRICT && (!proven || steps.some((step) => !step.passed))) process.exit(1);
