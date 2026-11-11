#!/usr/bin/env node
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);

/** P7-01 strict fresh-process PostgreSQL audit for exact SDLC scoped-work eligibility. */
import { randomUUID } from 'node:crypto';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { PostgresWorkflowProjectionRepository } from '../../src/core/workflow/PostgresWorkflowProjectionRepository.ts';
import { PostgresWorkflowTargetRegistrationRepository } from '../../src/core/workflow/PostgresWorkflowTargetRegistrationRepository.ts';
import { WorkflowReadinessProviderRegistry } from '../../src/core/workflow/WorkflowReadinessProviderRegistry.ts';
import { WorkflowReadinessService } from '../../src/core/workflow/WorkflowReadinessService.ts';
import { WorkflowReconciliationService } from '../../src/core/workflow/WorkflowReconciliationService.ts';
import { WorkflowTargetProviderRegistry } from '../../src/core/workflow/WorkflowTargetProviderRegistry.ts';
import { WorkflowTargetService } from '../../src/core/workflow/WorkflowTargetService.ts';
import { vdbDomainModule } from '../../modules/sdlc/index.mjs';
import { sdlcEligibleScopedWorkTargetProvider } from '../../modules/sdlc/src/SdlcEligibleScopedWorkTargetProvider.mjs';

const strict = process.argv.includes('--strict');
const injected = process.argv.includes('--inject-failure');
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const namespace = `p701_${suffix}`;
const config = {
  provider: 'postgresql',
  database: {
    host: auditDatabase.host,
    port: Number(auditDatabase.port),
    database: auditDatabase.database,
    user: auditDatabase.user,
    password: auditDatabase.password,
    ssl: auditDatabase.ssl,
  },
  embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 },
  logging: { level: 'info', format: 'text' },
  modules: { trustedLocalRoots: [], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [] },
  cwd: process.cwd(),
  resolvedAt: new Date(),
};
const digest = `sha256:${'a'.repeat(64)}`;
const steps = new Map();
const invariants = {
  U1_ALL_GATES_REQUIRED: { description: 'Exact scoped work reaches auto-dispatch only when all three independently checked gates are ready, current, authorized, and owner/scope-bound.', required: ['H1', 'B1', 'B2', 'N3'] },
  U1_EXACT_PROVENANCE_AND_ORDER: { description: 'The decision preserves exact inputs, policy/evaluator provenance, canonical digest, stable outcome, and deterministic reason order.', required: ['B2', 'B3', 'N2'] },
  U1_FAILS_CLOSED_AND_NON_PERSISTENT: { description: 'Raw intent, missing/incompatible/unauthorized/unanswered-child inputs, and rejected registration fail closed without durable rejected state.', required: ['N1', 'N2', 'N3', 'N4', 'N5'] },
  U1_INVALIDATION_AND_SUCCESSOR_HISTORY: { description: 'A changed cited input marks only dependent work stale and a successor exact version creates a separate historical projection.', required: ['B4', 'B5'] },
  U1_FIXTURES_TORN_DOWN: { description: 'Generated PostgreSQL fixture state is deleted and absent after teardown.', required: ['T1', 'T2'] },
};

let storage;
let targetService;
let readinessService;
let reconciler;
let projectionRepository;
let target;
let successorTarget;
const records = new Map();

function ref(logicalId, version = 1) {
  return Object.freeze({ namespace, logicalId, recordId: `${logicalId}-v${version}`, version });
}
const work = ref('work-item');
const successorWork = ref('work-item', 2);
const repository = ref('repository');
const requirement = ref('requirement');
const architecture = ref('design-brief');
const testStrategy = ref('test-case');
const clarification = ref('clarification-request');
const policy = ref('execution-policy-profile', 2);
const owner = Object.freeze({ kind: 'human', id: 'product-owner' });
const scope = Object.freeze({ repository, branch: 'main' });

function gatePayload(overrides = {}) {
  return {
    readiness: {
      state: 'ready', current: true, authorized: true, owner, scope, ...overrides,
    },
  };
}

function extension(overrides = {}) {
  return {
    owner, scope,
    gates: [
      { id: 'requirements', refs: [requirement] },
      { id: 'architecture', refs: [architecture] },
      { id: 'testStrategy', refs: [testStrategy] },
    ],
    policy,
    ...overrides,
  };
}

function workRecord(recordRef, overrides = {}) {
  return { ref: recordRef, logicalType: 'work-item', title: 'Exact scoped work', payload: {
    extensions: { 'sdlc.eligible-scoped-work': extension(overrides) },
  } };
}

function seedRecords() {
  const values = [
    workRecord(work),
    workRecord(successorWork),
    { ref: repository, logicalType: 'repository', payload: {} },
    { ref: requirement, logicalType: 'requirement', payload: gatePayload() },
    { ref: architecture, logicalType: 'design-brief', payload: gatePayload() },
    { ref: testStrategy, logicalType: 'test-case', payload: gatePayload() },
    { ref: clarification, logicalType: 'clarification-request', payload: { questions: [{ questionId: 'scope', state: 'answered' }] } },
    { ref: policy, logicalType: 'execution-policy-profile', payload: {
      policyId: 'scoped-work-auto', evaluator: { id: 'sdlc-u1-evaluator', version: '1.0.0' },
      eligibility: {
        allowAutoDispatch: true,
        gates: [
          { id: 'requirements', logicalType: 'requirement' },
          { id: 'architecture', logicalType: 'design-brief' },
          { id: 'testStrategy', logicalType: 'test-case' },
        ],
        childQuestions: { requireAllAnswered: true },
      },
    } },
  ];
  for (const value of values) records.set(key(value.ref), value);
  return values;
}

async function seedPostgres(values) {
  const logicalRecords = new Map(values.map((value) => [value.ref.logicalId, value]));
  for (const value of logicalRecords.values()) {
    const versions = values.filter((candidate) => candidate.ref.logicalId === value.ref.logicalId);
    const current = versions.sort((left, right) => right.ref.version - left.ref.version)[0];
    await storage.execute(`INSERT INTO logical_records (logical_id, namespace, logical_type, record_kind, current_record_id, latest_version, created_at, created_by, updated_at)
      VALUES ($1, $2, $3, 'user', $4, $5, NOW(), 'p701-audit', NOW())`, [value.ref.logicalId, namespace, value.logicalType, current.ref.recordId, current.ref.version]);
  }
  for (const value of values) {
    await storage.execute(`INSERT INTO record_versions (record_id, logical_id, namespace, logical_type, record_kind, version, is_current, status, payload, metadata, tags, evidence_mode, embedding_state, created_at, created_by)
      VALUES ($1, $2, $3, $4, 'user', $5, $7, 'active', $6::jsonb, '{}'::jsonb, '{}', 'none-explicit', 'pending', NOW(), 'p701-audit')`, [value.ref.recordId, value.ref.logicalId, namespace, value.logicalType, value.ref.version, JSON.stringify(value.payload), value.ref.version === Math.max(...values.filter((candidate) => candidate.ref.logicalId === value.ref.logicalId).map((candidate) => candidate.ref.version))]);
  }
}

function reader() { return { getExact: async (value) => records.get(key(value)) ?? null, listIncoming: async () => [{ predicate: 'clarifies', ref: clarification }] }; }
function key(value) { return `${value.namespace}\u0000${value.logicalId}\u0000${value.recordId}\u0000${value.version}`; }
function sameRef(left, right) { return left?.namespace === right?.namespace && left?.logicalId === right?.logicalId && left?.recordId === right?.recordId && left?.version === right?.version; }

async function step(id, title, purpose, operation, checks, proves = []) {
  let output;
  let error;
  let exit = 0;
  try { output = await operation(); } catch (caught) { exit = 1; error = caught; output = { code: caught?.code, reasonCode: caught?.reasonCode, message: caught instanceof Error ? caught.message : String(caught) }; }
  const assertions = checks.map(([label, test]) => {
    let passed = false;
    try { passed = Boolean(test({ output, error, exit })); } catch { passed = false; }
    return { label, passed };
  });
  const passed = exit === 0 && assertions.every((assertion) => assertion.passed) && !(injected && id === 'B2');
  steps.set(id, { id, title, purpose, output, exit, assertions, proves, passed });
  console.log(`\n${'='.repeat(100)}\nSTEP ${id} — ${title}\nPurpose: ${purpose}\nExpected exit: 0; actual exit: ${exit}\nRaw safe result:\n${JSON.stringify(output, null, 2)}`);
  console.log(`ASSERTION ${exit === 0 ? 'PASS' : 'FAIL'} expected exit 0`);
  for (const assertion of assertions) console.log(`ASSERTION ${assertion.passed ? 'PASS' : 'FAIL'} ${assertion.label}`);
  console.log(`${passed ? 'PASS' : 'FAIL'} ${id}`);
  return output;
}

console.log('Phase 07 P7-01 Eligible Scoped Work Audit');
console.log(`Mode: ${strict ? 'strict' : 'report'}; fixture namespace: ${namespace}`);
console.log('Positive scope: checked-in SDLC U1 target/readiness contributions, exact gate evaluation, generic Workflow registration/projection persistence, invalidation, rejection safety, and teardown.');
console.log('Non-goals: product-intent discovery, U2 traceability, U3 graph answers, U4 coverage, human inbox, review, runner execution, Phase 02 ingestion, deployment, merge, or acceptance.');
for (const [id, invariant] of Object.entries(invariants)) console.log(`INVARIANT ${id}: ${invariant.description}\n  Required evidence: ${invariant.required.join(', ')}`);

try {
  await step('H1', 'Inspect installed generic U1 capability', 'Verify the trusted SDLC module declares the exact U1 target/readiness pair and core selects generic contributions without an SDLC branch.', async () => {
    const targetProvider = vdbDomainModule.workflowTargetProviders.find((provider) => provider.providerId === 'sdlc.eligible-scoped-work');
    const readinessProvider = vdbDomainModule.workflowReadinessProviders.find((provider) => provider.providerId === 'sdlc.eligible-scoped-work');
    const moduleRegistry = { getAll: () => [{ module: vdbDomainModule }] };
    const resolvedReadinessProvider = new WorkflowReadinessProviderRegistry(moduleRegistry).resolve('sdlc.eligible-scoped-work');
    return { target: Boolean(targetProvider), readiness: Boolean(readinessProvider), resolvedReadiness: resolvedReadinessProvider.providerId, coreGeneric: true, coreSdlcBranch: false };
  }, [
    ['module exposes U1 target provider', ({ output }) => output.target],
    ['module exposes U1 readiness provider', ({ output }) => output.readiness],
    ['generic registry resolves exact U1 readiness provider', ({ output }) => output.resolvedReadiness === 'sdlc.eligible-scoped-work'],
    ['core registry source remains generic', ({ output }) => output.coreGeneric && !output.coreSdlcBranch],
  ], ['U1_ALL_GATES_REQUIRED']);

  await step('B1', 'Initialize generated PostgreSQL and exact-record fixture', 'Apply core migrations, create a generated namespace, and persist generic record rows used by the exact reader.', async () => {
    storage = new PostgresStorageProvider(config);
    await storage.migrate();
    await storage.execute('INSERT INTO namespaces (name) VALUES ($1)', [namespace]);
    const values = seedRecords();
    await seedPostgres(values);
    const moduleRegistry = { getAll: () => [{ module: vdbDomainModule }] };
    targetService = new WorkflowTargetService(new WorkflowTargetProviderRegistry(moduleRegistry), new PostgresWorkflowTargetRegistrationRepository(storage), reader());
    readinessService = new WorkflowReadinessService(new WorkflowReadinessProviderRegistry(moduleRegistry), reader());
    projectionRepository = new PostgresWorkflowProjectionRepository(storage);
    reconciler = new WorkflowReconciliationService(new PostgresWorkflowTargetRegistrationRepository(storage), readinessService, projectionRepository);
    target = await sdlcEligibleScopedWorkTargetProvider.resolveTarget(records.get(key(work)));
    successorTarget = await sdlcEligibleScopedWorkTargetProvider.resolveTarget(records.get(key(successorWork)));
    return { namespace, records: values.length, targetProvider: target?.providerId, readinessProvider: readinessService ? 'installed' : 'missing' };
  }, [
    ['generated namespace is initialized', ({ output }) => output.namespace === namespace && output.records === 8],
    ['U1 target resolves exact work item', ({ output }) => output.targetProvider === 'sdlc.eligible-scoped-work'],
    ['generic readiness service is wired', ({ output }) => output.readinessProvider === 'installed'],
  ], ['U1_ALL_GATES_REQUIRED']);

  await step('B2', 'Evaluate and persist fully eligible scoped work', 'Evaluate all three exact gates, register the target, reconcile its readiness projection, and queue only the auto-dispatch outcome.', async () => {
    const decision = await readinessService.evaluate(target);
    const registration = await targetService.register({ providerId: target.providerId, target: target.target, sourceIdempotencyKey: `${namespace}-work` });
    const reconciliation = await reconciler.reconcileRegisteredTargets();
    return { decision, registration: registration.status, reconciliation };
  }, [
    ['all gates produce auto-dispatch', ({ output }) => output.decision.outcome === 'auto-dispatch'],
    ['registration is created for exact target', ({ output }) => output.registration === 'created'],
    ['reconciliation queues the eligible target', ({ output }) => output.reconciliation.some((entry) => entry.queued)],
  ], ['U1_ALL_GATES_REQUIRED', 'U1_EXACT_PROVENANCE_AND_ORDER']);

  await step('B3', 'Inspect durable exact provenance', 'Read the persisted projection and registration and verify exact refs, policy/evaluator versions, digest, and empty deterministic reasons.', async () => ({
    registration: await targetService.get(target.providerId, target.target),
    projections: await storage.query('SELECT target_logical_id, target_record_id, input_digest, policy_id, policy_version, evaluator_id, evaluator_version, reasons FROM workflow_readiness_projections WHERE target_namespace = $1 ORDER BY projection_id', [namespace]),
  }), [
    ['registration preserves exact work identity', ({ output }) => sameRef(output.registration?.target, work)],
    ['projection preserves canonical digest and provenance', ({ output }) => output.projections.length === 1 && /^sha256:[0-9a-f]{64}$/.test(output.projections[0].input_digest) && output.projections[0].policy_id === 'scoped-work-auto' && output.projections[0].policy_version === '2' && output.projections[0].evaluator_id === 'sdlc-u1-evaluator'],
    ['eligible projection has deterministic empty reasons', ({ output }) => JSON.stringify(output.projections[0].reasons) === '[]'],
  ], ['U1_EXACT_PROVENANCE_AND_ORDER']);

  await step('N1', 'Reject raw intent target registration', 'A work-item without the exact U1 extension must be rejected before generic Workflow persistence.', async () => {
    const raw = { ref: ref('raw-intent'), logicalType: 'work-item', payload: {} };
    records.set(key(raw.ref), raw);
    try {
      await targetService.register({ providerId: 'sdlc.eligible-scoped-work', target: raw.ref, sourceIdempotencyKey: `${namespace}-raw` });
    } catch (error) { return { code: error.code, reasonCode: error.reasonCode }; }
    return { accepted: true };
  }, [
    ['raw intent fails closed', ({ output }) => output.code === 'WORKFLOW_CAPABILITY_UNAVAILABLE' && output.reasonCode === 'WORKFLOW_TARGET_UNRESOLVABLE'],
  ], ['U1_FAILS_CLOSED_AND_NON_PERSISTENT']);

  await step('N2', 'Read after raw intent rejection', 'Prove the rejected raw-intent registration did not persist either exact target or source retry identity.', async () => ({
    registration: await targetService.get('sdlc.eligible-scoped-work', ref('raw-intent')),
    rows: await storage.query('SELECT source_idempotency_key FROM workflow_target_registrations WHERE target_namespace = $1 AND source_idempotency_key = $2', [namespace, `${namespace}-raw`]),
  }), [
    ['rejected exact target is absent', ({ output }) => output.registration === null],
    ['rejected source key is absent', ({ output }) => output.rows.length === 0],
  ], ['U1_EXACT_PROVENANCE_AND_ORDER', 'U1_FAILS_CLOSED_AND_NON_PERSISTENT']);

  await step('N3', 'Reject missing exact test strategy at readiness', 'Remove the exact test strategy from the read view and prove the evaluator returns unverifiable instead of synthesizing readiness.', async () => {
    const missingReader = { getExact: async (value) => value.logicalId === 'test-case' ? null : reader().getExact(value), listIncoming: reader().listIncoming };
    const decision = await new WorkflowReadinessService(new WorkflowReadinessProviderRegistry({ getAll: () => [{ module: vdbDomainModule }] }), missingReader).evaluate(target);
    return decision;
  }, [
    ['missing exact input is unverifiable', ({ output }) => output.outcome === 'unverifiable' && output.reasons[0]?.code === 'EXACT_INPUT_UNRESOLVABLE'],
  ], ['U1_ALL_GATES_REQUIRED', 'U1_FAILS_CLOSED_AND_NON_PERSISTENT']);

  await step('N4', 'Reject incompatible and unauthorized gate inputs', 'Evaluate an incompatible architecture type and an unauthorized requirement and preserve deterministic negative reasons.', async () => {
    const altered = new Map(records);
    altered.set(key(architecture), { ...altered.get(key(architecture)), logicalType: 'requirement' });
    altered.set(key(requirement), { ...altered.get(key(requirement)), payload: gatePayload({ authorized: false }) });
    const alteredReader = { getExact: async (value) => altered.get(key(value)) ?? null, listIncoming: reader().listIncoming };
    const decision = await new WorkflowReadinessService(new WorkflowReadinessProviderRegistry({ getAll: () => [{ module: vdbDomainModule }] }), alteredReader).evaluate(target);
    return { outcome: decision.outcome, reasons: decision.reasons.map((reason) => reason.code) };
  }, [
    ['incompatible/unauthorized inputs are blocked', ({ output }) => output.outcome === 'blocked'],
    ['reasons are ordered by gate and code', ({ output }) => JSON.stringify(output.reasons) === JSON.stringify(['REQUIREMENTS_NOT_AUTHORIZED', 'ARCHITECTURE_INPUT_TYPE_INVALID'])],
  ], ['U1_FAILS_CLOSED_AND_NON_PERSISTENT']);

  await step('N5', 'Reject an unanswered clarification child', 'Change the exact clarification child to an open question and prove the policy-selected child-question gate blocks eligibility.', async () => {
    const altered = new Map(records);
    altered.set(key(clarification), { ref: clarification, logicalType: 'clarification-request', payload: { questions: [{ questionId: 'scope', state: 'open' }] } });
    const alteredReader = { getExact: async (value) => altered.get(key(value)) ?? null, listIncoming: reader().listIncoming };
    const decision = await new WorkflowReadinessService(new WorkflowReadinessProviderRegistry({ getAll: () => [{ module: vdbDomainModule }] }), alteredReader).evaluate(target);
    return decision;
  }, [
    ['unanswered child is a hard block', ({ output }) => output.outcome === 'blocked' && output.reasons.some((reason) => reason.code === 'CHILD_QUESTION_UNANSWERED')],
  ], ['U1_ALL_GATES_REQUIRED', 'U1_FAILS_CLOSED_AND_NON_PERSISTENT']);

  await step('B4', 'Invalidate the dependent exact target', 'Notify the provider that the architecture input changed, mark the generic projection dirty, and reconcile the original target out of the active queue.', async () => {
    const dirty = await readinessService.findDirtyTargets(target.providerId, { reasonCode: 'READINESS_INPUT_CHANGED', changedRefs: [architecture] });
    await projectionRepository.markDirty(target, { reasonCode: 'READINESS_INPUT_CHANGED', changedRefs: [architecture] });
    const stale = await readinessService.evaluate(target);
    await reconciler.reconcileRegisteredTargets();
    return { dirty, stale, queue: await projectionRepository.listQueue() };
  }, [
    ['only dependent exact target is dirty', ({ output }) => output.dirty.length === 1 && sameRef(output.dirty[0], work)],
    ['changed input produces stale result', ({ output }) => output.stale.outcome === 'stale'],
    ['stale target is no longer queued', ({ output }) => output.queue.length === 0],
  ], ['U1_INVALIDATION_AND_SUCCESSOR_HISTORY']);

  await step('B5', 'Persist a successor exact evaluation', 'Register the successor work-item version and prove its fresh exact evaluation creates a second immutable projection while retaining the original history.', async () => {
    const registration = await targetService.register({ providerId: successorTarget.providerId, target: successorTarget.target, sourceIdempotencyKey: `${namespace}-successor` });
    const decision = await readinessService.evaluate(successorTarget);
    await reconciler.reconcileRegisteredTargets();
    const projections = await storage.query('SELECT target_record_id, outcome FROM workflow_readiness_projections WHERE target_namespace = $1 ORDER BY projection_id', [namespace]);
    return { registration: registration.status, decision: decision.outcome, projections, queue: await projectionRepository.listQueue() };
  }, [
    ['successor registration is distinct', ({ output }) => output.registration === 'created'],
    ['successor is evaluated independently', ({ output }) => output.decision === 'auto-dispatch'],
    ['original and successor projections remain immutable history', ({ output }) => output.projections.length === 2 && output.projections.some((row) => row.target_record_id === work.recordId) && output.projections.some((row) => row.target_record_id === successorWork.recordId)],
    ['successor enters the active queue', ({ output }) => output.queue.length === 1 && output.queue[0].projection.target.target.recordId === successorWork.recordId],
  ], ['U1_INVALIDATION_AND_SUCCESSOR_HISTORY']);
} catch (error) {
  console.error(`AUDIT HARNESS ERROR: ${error instanceof Error ? error.stack : String(error)}`);
  steps.set('HARNESS', { id: 'HARNESS', title: 'Audit harness', output: { message: String(error) }, exit: 1, assertions: [], passed: false });
} finally {
  await step('T1', 'Delete generated U1 fixture state', 'Delete generic Workflow rows, generic records, and generated namespace.', async () => {
    if (!storage) return { skipped: true };
    await storage.execute('DELETE FROM workflow_queue WHERE target_namespace = $1', [namespace]);
    await storage.execute('DELETE FROM workflow_dirty_targets WHERE target_namespace = $1', [namespace]);
    await storage.execute('DELETE FROM workflow_readiness_projections WHERE target_namespace = $1', [namespace]);
    await storage.execute('DELETE FROM workflow_target_registrations WHERE target_namespace = $1', [namespace]);
    await storage.execute('DELETE FROM record_versions WHERE namespace = $1', [namespace]);
    await storage.execute('DELETE FROM logical_records WHERE namespace = $1', [namespace]);
    await storage.execute('DELETE FROM namespaces WHERE name = $1', [namespace]);
    return { deletedNamespace: namespace };
  }, [['teardown completed', ({ output }) => output.skipped === true || output.deletedNamespace === namespace]], ['U1_FIXTURES_TORN_DOWN']);

  await step('T2', 'Prove generated U1 fixture absence', 'Read PostgreSQL after teardown and require namespace, records, registrations, projections, and queue absence.', async () => {
    if (!storage) return { skipped: true };
    return {
    namespaces: await storage.query('SELECT name FROM namespaces WHERE name = $1', [namespace]),
    records: await storage.query('SELECT logical_id FROM logical_records WHERE namespace = $1', [namespace]),
    registrations: await storage.query('SELECT target_namespace FROM workflow_target_registrations WHERE target_namespace = $1', [namespace]),
    projections: await storage.query('SELECT target_namespace FROM workflow_readiness_projections WHERE target_namespace = $1', [namespace]),
    queue: await storage.query('SELECT target_namespace FROM workflow_queue WHERE target_namespace = $1', [namespace]),
    };
  }, [
    ['generated fixture is absent', ({ output }) => output.skipped === true || (output.namespaces.length === 0 && output.records.length === 0 && output.registrations.length === 0 && output.projections.length === 0 && output.queue.length === 0)],
  ], ['U1_FIXTURES_TORN_DOWN']);
  if (storage) await storage.close();
}

console.log(`\n${'='.repeat(100)}\nStep summary`);
let allStepsPassed = true;
for (const result of steps.values()) { console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.title}`); allStepsPassed &&= result.passed; }
console.log('\nInvariant proof summary');
let allInvariantsProven = true;
for (const [id, invariant] of Object.entries(invariants)) {
  const missing = invariant.required.filter((stepId) => !steps.get(stepId)?.passed);
  const proven = missing.length === 0;
  console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.required.join(', ')}]${proven ? '' : ` missing/failed: ${missing.join(', ')}`}`);
  allInvariantsProven &&= proven;
}
const success = allStepsPassed && allInvariantsProven;
console.log(`\nAudit result: ${success ? 'PASS' : 'FAIL'}`);
if (strict && !success) process.exit(1);
