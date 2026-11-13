#!/usr/bin/env node
import { auditDatabaseArgs, auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
const databaseArgs = auditDatabaseArgs(auditDatabase);

/** Fresh-process P3-24 audit for temporal relationship-policy definition admission. */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { startManagedVectorServer } from './support/managed_vector_server.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const CLI = join(ROOT, 'src', 'cli', 'main.ts');
const STRICT = process.argv.includes('--strict');
const namespace = `p324policy${Date.now().toString(36)}`;
const steps = [];
const managedServer = await startManagedVectorServer({ database: auditDatabase });
process.once('exit', () => managedServer.stop());
process.once('SIGTERM', () => { managedServer.stop(); process.exit(143); });
const invariants = {
  TEMPORAL_POLICY_DEFINITION_IS_COMPLETE: ['H1', 'B1', 'B2', 'B3'],
  TEMPORAL_POLICY_DEFINITION_REJECTS_INVALID_INPUT_ATOMICALLY: ['N1', 'N2', 'N3'],
  TEMPORAL_POLICY_DEFINITION_FIXTURES_ARE_TORN_DOWN: ['T1', 'T2'],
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

console.log(`${'='.repeat(110)}\nTemporal Policy Definition Audit\n${'='.repeat(110)}`);
console.log(`Repository: ${ROOT}\nMode: ${STRICT ? 'strict' : 'default'}\nNamespace: ${namespace}`);
console.log('Scope: public relationship-definition installation validates recognized carry policies and closed RFC 6901 dependency selectors before durable activation.');
console.log('Non-goals: policy snapshot provenance, lifecycle execution, route completeness, Phase 04 federation, and Phase 05 retrieval remain separate P3-24 work.');
for (const [id, required] of Object.entries(invariants)) console.log(`INVARIANT ${id} requires ${required.join(', ')}`);

try {
  run('H1', 'Discover definition installation contract', 'Public discovery proof for the governed definition route.', ['relationship', 'definition', 'install', '--help'], 0, [
    ['documents the required closed definition JSON input', ({ stdout }) => stdout.includes('--definition')],
  ]);
  run('B1', 'Create isolated audit namespace', 'Fixture isolation for durable definition installation.', ['namespace', 'create', namespace, '--json'], 0, [
    ['returns the generated namespace', ({ parsed }) => parsed?.name === namespace],
  ]);
  run('B2', 'Install a complete temporal policy definition', 'Positive proof that a recognized policy and valid source/target RFC 6901 selectors persist together.', ['relationship', 'definition', 'install', '--namespace', namespace, '--definition', JSON.stringify({ logicalId: 'policy-complete', predicate: 'policyComplete', category: 'logical', semanticFamily: 'audit.temporal', inversePredicate: 'completedByPolicy', storageMode: 'direct', crossNamespace: 'deny', carryPolicy: 'revalidate', dependencySelectors: { source: ['/status', '/a~1b'], target: [''] }, ownerModuleId: 'audit', ownerModuleVersion: '1.0.0' }), '--json'], 0, [
    ['returns an installed definition receipt', ({ parsed }) => parsed?.logicalId === 'policy-complete' && parsed?.outcome === 'installed'],
  ]);
  run('B3', 'Read installed policy definition', 'Durable-state proof for the recognized policy and exact selector values.', ['get', 'policy-complete', '--namespace', namespace, '--json'], 0, [
    ['persists carry policy and both selector sides', ({ parsed }) => parsed?.payload?.carryPolicy === 'revalidate' && JSON.stringify(parsed?.payload?.dependencySelectors) === JSON.stringify({ source: ['/status', '/a~1b'], target: [''] })],
  ]);
  run('N1', 'Reject unknown carry policy', 'Invalid-policy rejection before a definition can be activated.', ['relationship', 'definition', 'install', '--namespace', namespace, '--definition', JSON.stringify({ logicalId: 'policy-invalid-carry', predicate: 'invalidCarry', category: 'logical', carryPolicy: 'invented', ownerModuleId: 'audit', ownerModuleVersion: '1.0.0' }), '--json'], 1, [
    ['returns DEFINITION_INVALID and INVALID_CARRY_POLICY', ({ parsed }) => parsed?.error === 'DEFINITION_INVALID' && parsed?.details?.issues?.some((issue) => issue?.code === 'INVALID_CARRY_POLICY')],
  ]);
  run('N2', 'Reject malformed dependency selector', 'Invalid-selector rejection before a definition can be activated.', ['relationship', 'definition', 'install', '--namespace', namespace, '--definition', JSON.stringify({ logicalId: 'policy-invalid-selector', predicate: 'invalidSelector', category: 'logical', carryPolicy: 'always', dependencySelectors: { source: ['/valid', 'not-a-pointer'] }, ownerModuleId: 'audit', ownerModuleVersion: '1.0.0' }), '--json'], 1, [
    ['returns DEFINITION_INVALID and INVALID_DEPENDENCY_SELECTORS', ({ parsed }) => parsed?.error === 'DEFINITION_INVALID' && parsed?.details?.issues?.some((issue) => issue?.code === 'INVALID_DEPENDENCY_SELECTORS')],
  ]);
  run('N3', 'Read after rejected definitions', 'Atomicity proof: invalid definitions did not create durable records or active policies.', ['list', '--namespace', namespace, '--json'], 0, [
    ['contains only the accepted definition record', ({ parsed }) => Array.isArray(parsed?.records) && parsed.records.some((record) => record.logicalId === 'policy-complete') && !parsed.records.some((record) => record.logicalId === 'policy-invalid-carry' || record.logicalId === 'policy-invalid-selector')],
  ]);
} finally {
  run('T1', 'Delete isolated policy namespace', 'Remove all audit-created durable state.', ['namespace', 'delete', namespace, '--force', '--json'], 0, [
    ['confirms namespace deletion', ({ parsed }) => parsed?.deleted === true],
  ]);
  run('T2', 'Prove policy namespace absence', 'Final fixture-leak check.', ['namespace', 'list', '--json'], 0, [
    ['generated namespace is absent', ({ parsed }) => Array.isArray(parsed?.namespaces) && !parsed.namespaces.some((entry) => entry.name === namespace)],
  ]);
}

console.log(`\n${'='.repeat(110)}\nAudit Summary\n${'='.repeat(110)}`);
let proven = true;
for (const step of steps) console.log(`${step.passed ? 'PASS' : 'FAIL'} ${step.id}`);
for (const [id, required] of Object.entries(invariants)) { const pass = required.every((stepId) => steps.some((step) => step.id === stepId && step.passed)); console.log(`${pass ? 'PROVEN' : 'NOT PROVEN'} ${id} [${required.join(', ')}]`); proven &&= pass; }
managedServer.stop();
if (STRICT && (!proven || steps.some((step) => !step.passed))) process.exit(1);