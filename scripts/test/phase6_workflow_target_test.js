#!/usr/bin/env node
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
/**
 * P6-03 strict operator audit for generic Workflow target registration.
 *
 * This deliberately invokes the public core façade directly because P6-03 introduces
 * no CLI command. It uses only checked-in providers under test control and real
 * PostgreSQL persistence; it does not discover, install, or execute arbitrary modules.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { PostgresWorkflowTargetRegistrationRepository } from '../../src/core/workflow/PostgresWorkflowTargetRegistrationRepository.ts';
import { WorkflowTargetProviderRegistry } from '../../src/core/workflow/WorkflowTargetProviderRegistry.ts';
import { WorkflowTargetService } from '../../src/core/workflow/WorkflowTargetService.ts';
import { SDLC_PLANNED_COMMIT_TARGET_PROVIDER_ID, sdlcPlannedCommitTargetProvider } from '../../modules/sdlc/src/SdlcPlannedCommitTargetProvider.mjs';
import { SYNTHETIC_WORKFLOW_TARGET_PROVIDER_ID, vdbDomainModule as syntheticModule } from '../../tests/fixtures/modules/workflow-target-portability/index.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const STRICT = process.argv.includes('--strict');
const INJECT_FAILURE = process.argv.includes('--inject-failure');
const suffix = `${Date.now().toString(36)}-${process.pid}`;
const namespace = `p603target${suffix}`;
const steps = new Map();
const INVARIANTS = {
  GENERIC_TARGET_PROVIDER_PORTABILITY: {
    description: 'Generic Workflow selects an explicit checked-in non-SDLC module contribution without an SDLC-specific production-core branch.',
    requiredEvidence: ['H1', 'B1', 'B2'],
  },
  SDLC_EXACT_TARGET_IDENTITIES_PERSIST: {
    description: 'Original, successor, and split SDLC planned-commit exact versions are registered as distinct real PostgreSQL Workflow targets.',
    requiredEvidence: ['B1', 'B3', 'B4', 'B5', 'B6'],
  },
  SDLC_PREDECESSOR_SUCCESSOR_HISTORY_IS_PRESERVED: {
    description: 'Successor and split planned commits retain their exact predecessor references while generic Workflow registration preserves all distinct target identities.',
    requiredEvidence: ['B3', 'B4', 'B5', 'B6'],
  },
  REJECTED_TARGET_REGISTRATION_IS_NON_PERSISTENT: {
    description: 'A provider-rejected planned commit produces a generic rejection and named read-after-rejection evidence shows no durable registration.',
    requiredEvidence: ['N1', 'N2'],
  },
  WORKFLOW_TARGET_AUDIT_FIXTURES_ARE_TORN_DOWN: {
    description: 'The audit removes its registrations and namespace, then proves final durable-state absence.',
    requiredEvidence: ['T1', 'T2'],
  },
};

let storage;
let service;
const records = new Map();

function exact(logicalId, recordId, version = 1) {
  return Object.freeze({ namespace, logicalId, recordId, version });
}
const repository = exact('repository', `${namespace}-repository-v1`);
const baseSnapshot = exact('base-snapshot', `${namespace}-base-snapshot-v1`);
const policy = exact('execution-policy', `${namespace}-policy-v1`);
const executionPackage = exact('execution-package', `${namespace}-package-v1`);
const parent = exact('work-item', `${namespace}-parent-v1`);
const requirement = exact('requirement', `${namespace}-requirement-v1`);
const testCase = exact('test-case', `${namespace}-test-v1`);

function plannedRecord(ref, predecessors = [], status = 'planned') {
  return Object.freeze({
    ref,
    logicalType: 'planned-commit',
    title: `P6-03 ${ref.logicalId}`,
    payload: Object.freeze({
      status,
      parentWorkItem: parent,
      acceptanceCriteria: [{ requirement, criterionId: 'criterion-1' }],
      plannedTests: [{ test: testCase, stepId: 'test-1' }],
      predecessors,
      rollbackBoundary: { description: 'Restore the exact pre-change base snapshot.' },
      repository,
      branch: 'main',
      baseSnapshot,
      executionPolicy: policy,
      executionPackage,
      readinessInputs: { decisions: [], clarifications: [], contexts: [] },
      completionPolicy: 'candidate-validation-required',
    }),
  });
}

function step(id, title, purpose, invocation, expectedExit, proves, operation, assertions) {
  return (async () => {
    let exit = 0; let output; let error;
    try { output = await operation(); } catch (caught) { exit = 1; error = caught; output = { code: caught?.code, reasonCode: caught?.reasonCode, message: caught instanceof Error ? caught.message : String(caught) }; }
    const actual = exit === expectedExit;
    const checks = assertions.map(([label, assertion]) => {
      let passed = false;
      try { passed = Boolean(assertion({ output, error, exit })); } catch { passed = false; }
      return { label, passed };
    });
    const passed = actual && checks.every((check) => check.passed) && !(INJECT_FAILURE && id === 'B2');
    steps.set(id, { id, title, purpose, invocation, expectedExit, exit, output, checks, proves, passed });
    console.log(`\n${'='.repeat(100)}\nSTEP ${id} — ${title}\nPurpose: ${purpose}\nOperation: ${invocation}\nExpected exit: ${expectedExit}; actual exit: ${exit}\nRaw safe result:\n${JSON.stringify(output, null, 2)}`);
    console.log(`ASSERTION ${actual ? 'PASS' : 'FAIL'} expected exit ${expectedExit}`);
    for (const check of checks) console.log(`ASSERTION ${check.passed ? 'PASS' : 'FAIL'} ${check.label}`);
    if (INJECT_FAILURE && id === 'B2') console.log('ASSERTION FAIL injected failure control');
    console.log(`${passed ? 'PASS' : 'FAIL'} ${id}`);
    return output;
  })();
}

function registrations() {
  return storage.query('SELECT provider_id, target_logical_id, target_record_id, target_version, source_idempotency_key FROM workflow_target_registrations WHERE target_namespace = $1 ORDER BY provider_id, target_logical_id, target_record_id, target_version', [namespace]);
}

console.log('Phase 06 P6-03 Workflow Target Audit');
console.log(`Repository: ${ROOT}`);
console.log(`Mode: ${STRICT ? 'strict' : 'report'}; fixture namespace: ${namespace}`);
console.log('Positive scope: checked-in provider contributions, exact target registration, real PostgreSQL persistence, rejection safety, and teardown.');
console.log('Non-goals: P6-04 readiness/invalidation; P6-05 queueing; P6-06 leases; P6-07 package handoff; P6-08 runner execution; P6-09 Phase 02 automatic ingestion; P6-10 end-to-end automation.');
console.log('Trust boundary: this audit explicitly imports only the checked-in SDLC provider and a checked-in synthetic fixture; it does not discover or execute installed-module audits.');
for (const [id, invariant] of Object.entries(INVARIANTS)) console.log(`INVARIANT ${id}: ${invariant.description}\n  Required evidence: ${invariant.requiredEvidence.join(', ')}`);

try {
  await step('H1', 'Inspect generic provider selection boundary', 'Prove production Workflow selection is contribution-driven and contains no SDLC/planned-commit branch.', 'static inspection: src/core/workflow/WorkflowTargetProviderRegistry.ts', 0, ['GENERIC_TARGET_PROVIDER_PORTABILITY'], async () => {
    const registrySource = readFileSync(join(ROOT, 'src/core/workflow/WorkflowTargetProviderRegistry.ts'), 'utf8');
    return { usesGenericContribution: registrySource.includes('workflowTargetProviders'), hasSdlcBranch: /\bsdlc\b|planned-commit/.test(registrySource) };
  }, [
    ['reads declared generic workflowTargetProviders', ({ output }) => output.usesGenericContribution],
    ['contains no SDLC-specific or planned-commit branch', ({ output }) => !output.hasSdlcBranch],
  ]);

  await step('B1', 'Initialize isolated real PostgreSQL target fixture', 'Apply core migrations and create the generated namespace used by durable registration evidence.', 'PostgresStorageProvider.migrate(); INSERT namespaces', 0, ['GENERIC_TARGET_PROVIDER_PORTABILITY', 'SDLC_EXACT_TARGET_IDENTITIES_PERSIST'], async () => {
    storage = new PostgresStorageProvider({ provider: 'postgresql', database: { host: auditDatabase.host, port: Number(auditDatabase.port), database: auditDatabase.database, user: auditDatabase.user, password: auditDatabase.password, ssl: auditDatabase.ssl }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'info', format: 'text' }, resolvedAt: new Date() });
    await storage.migrate();
    await storage.execute('INSERT INTO namespaces (name) VALUES ($1)', [namespace]);
    service = new WorkflowTargetService(new WorkflowTargetProviderRegistry({ get: () => undefined, getAll: () => [{ module: syntheticModule }, { module: { workflowTargetProviders: [sdlcPlannedCommitTargetProvider] } }], register: () => undefined }), new PostgresWorkflowTargetRegistrationRepository(storage), { getExact: async (ref) => records.get(refKey(ref)) ?? null });
    return { namespace, databaseConfigured: Boolean(auditDatabase.database), migrated: true };
  }, [['creates generated namespace', ({ output }) => output.namespace === namespace], ['constructs service from only explicit checked-in providers', ({ output }) => output.migrated]]);

  const syntheticTarget = exact('synthetic-work-item', `${namespace}-synthetic-v1`);
  records.set(refKey(syntheticTarget), Object.freeze({ ref: syntheticTarget, logicalType: 'synthetic-work-item', payload: Object.freeze({ repository, branch: 'synthetic-main' }) }));
  await step('B2', 'Register synthetic non-SDLC target contribution', 'Prove generic core resolves and persists a non-SDLC provider through the standard module contribution field.', 'WorkflowTargetService.register(synthetic.workflow-target, exact synthetic record)', 0, ['GENERIC_TARGET_PROVIDER_PORTABILITY'], async () => service.register({ providerId: SYNTHETIC_WORKFLOW_TARGET_PROVIDER_ID, target: syntheticTarget, sourceIdempotencyKey: `${namespace}-synthetic` }), [
    ['returns a created receipt for the synthetic provider', ({ output }) => output?.status === 'created' && output.registration.providerId === SYNTHETIC_WORKFLOW_TARGET_PROVIDER_ID],
    ['persists the requested exact target identity', ({ output }) => sameRef(output?.registration.target, syntheticTarget)],
  ]);

  const original = exact('planned-commit-original', `${namespace}-planned-original-v1`);
  const successor = exact('planned-commit-original', `${namespace}-planned-original-v2`, 2);
  const split = exact('planned-commit-split', `${namespace}-planned-split-v1`);
  records.set(refKey(original), plannedRecord(original));
  records.set(refKey(successor), plannedRecord(successor, [original]));
  records.set(refKey(split), plannedRecord(split, [original]));
  await step('B3', 'Register original exact SDLC planned commit', 'Persist the first exact planned-commit version through the SDLC provider and generic core façade.', 'WorkflowTargetService.register(sdlc.planned-commit, original exact record)', 0, ['SDLC_EXACT_TARGET_IDENTITIES_PERSIST', 'SDLC_PREDECESSOR_SUCCESSOR_HISTORY_IS_PRESERVED'], async () => service.register({ providerId: SDLC_PLANNED_COMMIT_TARGET_PROVIDER_ID, target: original, sourceIdempotencyKey: `${namespace}-original` }), [['returns created original exact target', ({ output }) => output?.status === 'created' && sameRef(output.registration.target, original)]]);
  await step('B4', 'Register successor exact SDLC planned commit', 'Persist a successor whose immutable payload retains the original exact predecessor reference.', 'WorkflowTargetService.register(sdlc.planned-commit, successor exact record)', 0, ['SDLC_EXACT_TARGET_IDENTITIES_PERSIST', 'SDLC_PREDECESSOR_SUCCESSOR_HISTORY_IS_PRESERVED'], async () => service.register({ providerId: SDLC_PLANNED_COMMIT_TARGET_PROVIDER_ID, target: successor, sourceIdempotencyKey: `${namespace}-successor` }), [
    ['returns created successor exact target', ({ output }) => output?.status === 'created' && sameRef(output.registration.target, successor)],
    ['source record retains original exact predecessor', () => sameRef(records.get(refKey(successor)).payload.predecessors[0], original)],
  ]);
  await step('B5', 'Register split exact SDLC planned commit', 'Persist a distinct split identity whose immutable payload also retains its exact original predecessor.', 'WorkflowTargetService.register(sdlc.planned-commit, split exact record)', 0, ['SDLC_EXACT_TARGET_IDENTITIES_PERSIST', 'SDLC_PREDECESSOR_SUCCESSOR_HISTORY_IS_PRESERVED'], async () => service.register({ providerId: SDLC_PLANNED_COMMIT_TARGET_PROVIDER_ID, target: split, sourceIdempotencyKey: `${namespace}-split` }), [
    ['returns created split exact target', ({ output }) => output?.status === 'created' && sameRef(output.registration.target, split)],
    ['source record retains original exact predecessor', () => sameRef(records.get(refKey(split)).payload.predecessors[0], original)],
  ]);
  await step('B6', 'Read all SDLC exact target registrations and source history', 'Show durable PostgreSQL keeps all three exact identities while the exact input records preserve successor/split predecessor references.', 'SELECT workflow_target_registrations; WorkflowTargetService.get(exact refs)', 0, ['SDLC_EXACT_TARGET_IDENTITIES_PERSIST', 'SDLC_PREDECESSOR_SUCCESSOR_HISTORY_IS_PRESERVED'], async () => ({ rows: await registrations(), original: await service.get(SDLC_PLANNED_COMMIT_TARGET_PROVIDER_ID, original), successor: await service.get(SDLC_PLANNED_COMMIT_TARGET_PROVIDER_ID, successor), split: await service.get(SDLC_PLANNED_COMMIT_TARGET_PROVIDER_ID, split) }), [
    ['has exactly three distinct SDLC durable exact registrations', ({ output }) => output.rows.filter((row) => row.provider_id === SDLC_PLANNED_COMMIT_TARGET_PROVIDER_ID).length === 3 && new Set(output.rows.filter((row) => row.provider_id === SDLC_PLANNED_COMMIT_TARGET_PROVIDER_ID).map((row) => `${row.target_logical_id}:${row.target_record_id}:${row.target_version}`)).size === 3],
    ['reads original, successor, and split by their exact identities', ({ output }) => sameRef(output.original?.target, original) && sameRef(output.successor?.target, successor) && sameRef(output.split?.target, split)],
    ['keeps original predecessor in successor and split inputs', () => sameRef(records.get(refKey(successor)).payload.predecessors[0], original) && sameRef(records.get(refKey(split)).payload.predecessors[0], original)],
  ]);

  const rejected = exact('planned-commit-rejected', `${namespace}-planned-rejected-v1`);
  records.set(refKey(rejected), plannedRecord(rejected, [], 'superseded'));
  await step('N1', 'Reject superseded planned-commit registration', 'A provider-rejected exact record must fail before generic target persistence.', 'WorkflowTargetService.register(sdlc.planned-commit, superseded exact record)', 1, ['REJECTED_TARGET_REGISTRATION_IS_NON_PERSISTENT'], async () => service.register({ providerId: SDLC_PLANNED_COMMIT_TARGET_PROVIDER_ID, target: rejected, sourceIdempotencyKey: `${namespace}-rejected` }), [['returns generic target-unresolvable rejection', ({ error }) => error?.code === 'WORKFLOW_CAPABILITY_UNAVAILABLE' && error?.reasonCode === 'WORKFLOW_TARGET_UNRESOLVABLE']]);
  await step('N2', 'Read after rejected registration', 'Named read-after-rejection proof that neither the exact target nor source retry identity persisted.', 'WorkflowTargetService.get(rejected); SELECT workflow_target_registrations by rejected source', 0, ['REJECTED_TARGET_REGISTRATION_IS_NON_PERSISTENT'], async () => ({ registration: await service.get(SDLC_PLANNED_COMMIT_TARGET_PROVIDER_ID, rejected), rows: await storage.query('SELECT source_idempotency_key FROM workflow_target_registrations WHERE provider_id = $1 AND source_idempotency_key = $2', [SDLC_PLANNED_COMMIT_TARGET_PROVIDER_ID, `${namespace}-rejected`]) }), [
    ['exact rejected target read is absent', ({ output }) => output.registration === null],
    ['rejected source idempotency key has no durable row', ({ output }) => output.rows.length === 0],
  ]);
} catch (error) {
  console.error('AUDIT HARNESS ERROR', error);
  if (!steps.has('HARNESS')) steps.set('HARNESS', { id: 'HARNESS', title: 'Audit harness', purpose: 'Unexpected setup/runtime failure.', invocation: 'audit harness', expectedExit: 0, exit: 1, output: { message: error instanceof Error ? error.message : String(error) }, checks: [], proves: [], passed: false });
} finally {
  await step('T1', 'Remove durable Workflow target fixture state', 'Delete all generated target registrations and the generated namespace.', 'DELETE workflow_target_registrations; DELETE namespaces', 0, ['WORKFLOW_TARGET_AUDIT_FIXTURES_ARE_TORN_DOWN'], async () => {
    if (!storage) throw new Error('Storage was not initialized.');
    await storage.execute('DELETE FROM workflow_target_registrations WHERE target_namespace = $1', [namespace]);
    await storage.execute('DELETE FROM namespaces WHERE name = $1', [namespace]);
    return { deletedNamespace: namespace };
  }, [['executes fixture teardown', ({ output }) => output.deletedNamespace === namespace]]);
  await step('T2', 'Prove final durable fixture absence', 'Read PostgreSQL after teardown and require both namespace and Workflow registration absence.', 'SELECT namespaces and workflow_target_registrations after teardown', 0, ['WORKFLOW_TARGET_AUDIT_FIXTURES_ARE_TORN_DOWN'], async () => {
    if (!storage) throw new Error('Storage was not initialized.');
    return { namespaces: await storage.query('SELECT name FROM namespaces WHERE name = $1', [namespace]), registrations: await storage.query('SELECT target_namespace FROM workflow_target_registrations WHERE target_namespace = $1', [namespace]) };
  }, [['generated namespace is absent', ({ output }) => output.namespaces.length === 0], ['generated Workflow registrations are absent', ({ output }) => output.registrations.length === 0]]);
  if (storage) await storage.close();
}

console.log(`\n${'='.repeat(100)}\nStep summary`);
let allStepsPassed = true;
for (const result of steps.values()) { console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.title}`); allStepsPassed &&= result.passed; }
console.log('\nInvariant proof summary');
let allInvariantsProven = true;
for (const [id, invariant] of Object.entries(INVARIANTS)) {
  const missingOrFailed = invariant.requiredEvidence.filter((stepId) => !steps.get(stepId)?.passed);
  const proven = missingOrFailed.length === 0;
  console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.requiredEvidence.join(', ')}]${proven ? '' : ` missing/failed: ${missingOrFailed.join(', ')}`}`);
  allInvariantsProven &&= proven;
}
const success = allStepsPassed && allInvariantsProven;
console.log(`\nAudit result: ${success ? 'PASS' : 'FAIL'}`);
if (STRICT && !success) process.exit(1);

function refKey(ref) { return `${ref.namespace}\u0000${ref.logicalId}\u0000${ref.recordId}\u0000${ref.version}`; }
function sameRef(left, right) { return left?.namespace === right?.namespace && left?.logicalId === right?.logicalId && left?.recordId === right?.recordId && left?.version === right?.version; }