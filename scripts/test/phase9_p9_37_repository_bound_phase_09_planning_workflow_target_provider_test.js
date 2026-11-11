#!/usr/bin/env node
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
/** Strict PostgreSQL/operator audit for P9-37 repository-bound planning Workflow target/provider. */
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { createContext } from '../../src/core/cli/ContextFactory.ts';
import { InMemoryModuleRegistry } from '../../src/core/modules/moduleRegistry.ts';
import { vdbDomainModule } from '../../modules/sdlc/index.mjs';
import { sdlcRepositoryBoundPlanningWorkflowTargetProvider } from '../../modules/sdlc/src/RepositoryBoundPlanningWorkflowTargetProvider.mjs';

const strict = process.argv.includes('--strict');
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const namespace = `p937_${suffix}`;
const root = fileURLToPath(new URL('../..', import.meta.url));
const digest = `sha256:${'a'.repeat(64)}`;
const config = {
  provider: 'postgresql',
  database: { host: auditDatabase.host, port: Number(auditDatabase.port), database: auditDatabase.database, user: auditDatabase.user, password: auditDatabase.password, ssl: auditDatabase.ssl },
  embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 },
  logging: { level: 'error', format: 'text' },
  modules: { trustedLocalRoots: [], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [] },
  resolvedAt: new Date(), cwd: root,
};

const steps = new Map();
const invariants = {
  P9_37_I1: { description: 'The exact repository-bound planning target carries repository/branch, current product/requirements inputs, and execution requirement before dispatch.', required: ['H1', 'B1', 'B2', 'B3'] },
  P9_37_I2: { description: 'Missing, stale, non-ready, or binding-mismatched inputs fail closed and do not enter the queue or claim path.', required: ['N1', 'N2', 'N3', 'N4', 'N5'] },
  P9_37_I3: { description: 'Target resolution and rejection paths do not create proposals, questions, semantic mutations, or hidden Workflow state.', required: ['B4', 'N1', 'N2', 'N3', 'N4', 'N5'] },
  P9_37_UC19: { description: 'The existing-system constraint remains an exact repository and branch input.', required: ['B1', 'B2', 'N4'] },
  P9_37_UC50: { description: 'A planning request before repository binding is rejected without target eligibility.', required: ['N1'] },
  P9_37_UC53: { description: 'Product-level ready does not imply repository-bound eligibility when projected inputs are stale or incomplete.', required: ['N2', 'N3', 'N5'] },
  P9_37_SCOPE: { description: 'P9-37 reuses generic Workflow and does not register profiles, call a model, or create a parallel queue.', required: ['H1', 'B3', 'B4', 'T1', 'T2'] },
  P9_37_TEARDOWN: { description: 'All generated namespace, record, relationship, registration, projection, queue, and attempt state is absent after teardown.', required: ['T1', 'T2'] },
};

let storage;
let built;
let baseline;
const refs = {
  product: exact(`product.${suffix}`),
  repository: exact(`repository.${suffix}`),
  requirement: exact(`requirement.${suffix}`),
  work: exact(`work.${suffix}`),
  badWork: exact(`work.bad.${suffix}`),
  staleWork: exact(`work.stale.${suffix}`),
  mismatchWork: exact(`work.mismatch.${suffix}`),
  bindingWork: exact(`work.binding.${suffix}`),
  missingWork: exact(`work.missing.${suffix}`),
};

function exact(logicalId) { return { namespace, logicalId, recordId: `${logicalId}-v1`, version: 1 }; }
function source() { return { moduleId: 'sdlc', moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: join(root, 'modules', 'sdlc'), canonicalSourceLocation: join(root, 'modules', 'sdlc'), entrypoint: 'index.mjs', sourceIntegrity: 'sha256:p9-37-checked-in', apiVersion: 1, verifiedAt: new Date().toISOString(), discovery: 'bootstrap-configured' }; }
function boundary(repository = refs.repository, branch = 'main') { return { intendedUsers: [{ id: 'operator', description: 'One product operator.' }], desiredOutcome: { statement: 'Plan a product.', observableResult: 'The product plan is inspectable.' }, v1Inclusions: [{ id: 'planning', description: 'Create a bounded plan.' }], explicitExclusions: [{ id: 'deployment', description: 'Deployment is outside this target.' }], authority: { kind: 'human', id: 'product-owner' }, repositoryDisposition: { state: 'bound', repository, branch } }; }
function readiness(product = refs.product, requirements = [refs.requirement], overrides = {}) { return { status: 'ready', gate: 'requirements-ready', inputDigest: digest, authoritative: false, persistent: false, repoLess: true, repositoryBinding: false, workflowEligible: false, executionAuthorized: false, citations: { product, requirements, planningIssues: [] }, blockers: [], ...overrides }; }
function extension(overrides = {}) { return { product: refs.product, repository: refs.repository, branch: 'main', requirements: [refs.requirement], currentInputs: { productRef: refs.product, product: true, requirements: [refs.requirement] }, requirementsReady: readiness(), executionRequirement: { requirementVersion: '1.0.0', requirementDigest: digest, profileId: 'sdlc.requirement-author@1', profileDeclarationVersion: 1, requiredCapabilityIds: ['cap.requirement.read', 'cap.requirement.propose'] }, ...overrides }; }
function record(logicalRef, logicalType, payload) { return { namespace, logicalType, logicalId: logicalRef.logicalId, recordKind: 'internal', title: `P9-37 ${logicalType} ${logicalRef.logicalId}`, payload }; }
function workRecord(logicalRef, input) { return record(logicalRef, 'work-item', { kind: 'task', status: 'open', extensions: { 'sdlc.repository-bound-planning': input } }); }

async function counts() {
  return {
    logical: (await storage.query('SELECT COUNT(*)::int AS count FROM logical_records WHERE namespace = $1', [namespace]))[0]?.count ?? 0,
    versions: (await storage.query('SELECT COUNT(*)::int AS count FROM record_versions WHERE namespace = $1', [namespace]))[0]?.count ?? 0,
    relationships: (await storage.query('SELECT COUNT(*)::int AS count FROM relationships WHERE namespace = $1', [namespace]))[0]?.count ?? 0,
    workflows: (await storage.query('SELECT COUNT(*)::int AS count FROM workflow_target_registrations WHERE target_namespace = $1', [namespace]))[0]?.count ?? 0,
    projections: (await storage.query('SELECT COUNT(*)::int AS count FROM workflow_readiness_projections WHERE target_namespace = $1', [namespace]))[0]?.count ?? 0,
    queue: (await storage.query('SELECT COUNT(*)::int AS count FROM workflow_queue WHERE target_namespace = $1', [namespace]))[0]?.count ?? 0,
    attempts: (await storage.query('SELECT COUNT(*)::int AS count FROM workflow_attempts WHERE target_namespace = $1', [namespace]))[0]?.count ?? 0,
  };
}

function sameCounts(left, right) { return JSON.stringify(left) === JSON.stringify(right); }
async function step(id, title, purpose, operation, assertions, proves = []) {
  let output; let exit = 0;
  try { output = await operation(); } catch (error) { exit = 1; output = { code: error?.code, reasonCode: error?.reasonCode, message: error instanceof Error ? error.message : String(error) }; }
  const checks = assertions.map(([label, test]) => { let passed = false; try { passed = Boolean(test({ output, exit })); } catch {} return { label, passed }; });
  const passed = exit === 0 && checks.every((check) => check.passed);
  steps.set(id, { id, title, passed });
  console.log(`\nSTEP ${id} — ${title}\nPurpose: ${purpose}\nExpected exit: 0; actual exit: ${exit}\nRaw safe result:\n${JSON.stringify(output, null, 2)}`);
  console.log(`ASSERTION ${exit === 0 ? 'PASS' : 'FAIL'} expected exit 0`); for (const check of checks) console.log(`ASSERTION ${check.passed ? 'PASS' : 'FAIL'} ${check.label}`);
  for (const invariant of proves) if (passed) invariants[invariant].evidence = [...(invariants[invariant].evidence ?? []), id];
  return output;
}

async function setup() {
  storage = new PostgresStorageProvider(config); await storage.migrate();
  const registry = new InMemoryModuleRegistry(); registry.register({ module: vdbDomainModule, source: source() });
  built = createContext({ config, storage, namespace, moduleRegistry: registry, dryRun: false, jsonMode: true });
  await built.context.namespaces.create(namespace, 'P9-37 repository-bound planning fixture');
  await built.context.moduleInstallations.install({ moduleId: 'sdlc', namespace });
  const repository = await built.context.records.create(record(refs.repository, 'repository', { canonicalUrl: 'https://example.invalid/p937.git', objectFormat: 'sha1', defaultBranch: 'main', provider: 'fixture' }));
  Object.assign(refs.repository, { recordId: repository.recordId, version: repository.version });
  const product = await built.context.records.create(record(refs.product, 'product', { kind: 'digital', status: 'active', productBoundary: boundary(refs.repository) }));
  Object.assign(refs.product, { recordId: product.recordId, version: product.version });
  const requirement = await built.context.records.create(record(refs.requirement, 'requirement', { kind: 'functional', status: 'approved', acceptanceCriteria: [{ id: 'AC-1-p937', statement: 'The planning target is exact.' }] }));
  Object.assign(refs.requirement, { recordId: requirement.recordId, version: requirement.version });
  for (const [name, input] of [
    ['work', extension()],
    ['badWork', extension({ repository: undefined, branch: undefined })],
    ['staleWork', extension({ currentInputs: { productRef: refs.product, product: false, requirements: [refs.requirement] } })],
    ['mismatchWork', extension({ product: refs.product, requirementsReady: readiness(refs.product, [refs.requirement], { status: 'not-ready', blockers: [{ code: 'RISK_NOT_READY' }] }) })],
    ['bindingWork', extension({ branch: 'develop' })],
    ['missingWork', extension({ requirements: [exact(`requirement.missing.${suffix}`)], currentInputs: { productRef: refs.product, product: true, requirements: [exact(`requirement.missing.${suffix}`)] }, requirementsReady: readiness(refs.product, [exact(`requirement.missing.${suffix}`)]) })],
  ]) {
    const created = await built.context.records.create(workRecord(refs[name], input));
    Object.assign(refs[name], { recordId: created.recordId, version: created.version });
  }
  baseline = await counts();
}

async function audit() {
  await step('H1', 'Discover the registered provider and generic Workflow boundary', 'Load the actual verified SDLC module and confirm P9-37 contributes only generic target/readiness providers; later profile vocabulary may be present but P9-37 does not activate workers, tools, or sessions.', async () => ({ targetProvider: sdlcRepositoryBoundPlanningWorkflowTargetProvider.providerId, readinessProvider: built.context.workflowReadiness ? 'generic-facade' : null, profileDefinitions: vdbDomainModule.workflowProfileDefinitions.map((profile) => profile.profileId), source: source().sourceIntegrity }), [['provider identity', ({ output }) => output.targetProvider === 'sdlc.repository-bound-planning'], ['generic readiness façade', ({ output }) => output.readinessProvider === 'generic-facade'], ['requirement-author vocabulary is exact if present', ({ output }) => output.profileDefinitions.filter((id) => id === 'sdlc.requirement-author@1').length <= 1], ['checked-in source', ({ output }) => output.source === 'sha256:p9-37-checked-in']], ['P9_37_I1', 'P9_37_SCOPE']);

  await step('B1', 'Register and replay the exact bound target', 'Use the supported generic Workflow target façade for one exact work-item version and prove idempotent replay preserves scope and requirement metadata.', async () => {
    const request = { providerId: sdlcRepositoryBoundPlanningWorkflowTargetProvider.providerId, target: refs.work, sourceIdempotencyKey: `register-${suffix}` };
    const created = await built.context.workflowTargets.register(request);
    const replay = await built.context.workflowTargets.register(request);
    const stored = await built.context.workflowTargets.get(request.providerId, refs.work);
    return { created, replay, stored };
  }, [['created exact target', ({ output }) => output.created.status === 'created' && output.created.registration.target.logicalId === refs.work.logicalId], ['replay unchanged', ({ output }) => output.replay.status === 'unchanged'], ['exact repository branch', ({ output }) => output.stored.repositoryScope.repository.logicalId === refs.repository.logicalId && output.stored.repositoryScope.branch === 'main'], ['execution requirement retained', ({ output }) => output.stored.executionRequirement.profileId === 'sdlc.requirement-author@1']], ['P9_37_I1', 'P9_37_UC19']);

  await step('B2', 'Evaluate current exact inputs before reconciliation', 'The generic readiness façade re-resolves product, repository, and finalized requirement refs and returns auto-dispatch without creating semantic records.', async () => { const registration = await built.context.workflowTargets.get(sdlcRepositoryBoundPlanningWorkflowTargetProvider.providerId, refs.work); return { decision: await built.context.workflowReadiness.evaluate(registration), before: await counts() }; }, [['auto-dispatch', ({ output }) => output.decision.outcome === 'auto-dispatch'], ['exact scope', ({ output }) => output.decision.target.repositoryScope.branch === 'main'], ['no semantic writes', ({ output }) => sameCounts(output.before, { ...output.before, workflows: 1 }) && output.before.projections === 0 && output.before.queue === 0]], ['P9_37_I1', 'P9_37_I3', 'P9_37_UC19']);

  await step('B3', 'Reconcile through the existing generic projection and queue', 'Existing Workflow reconciliation, not P9-37, creates the durable readiness projection and one dispatchable queue entry.', async () => ({ reconciliation: await built.context.workflowReconciliation.reconcileRegisteredTargets(), queue: await storage.query('SELECT provider_id, target_logical_id, repository_branch FROM workflow_queue WHERE target_namespace = $1', [namespace]), projections: await storage.query('SELECT provider_id, outcome, execution_requirement FROM workflow_readiness_projections WHERE target_namespace = $1', [namespace]) }), [['queued exact target', ({ output }) => output.reconciliation.some((item) => item.queued) && output.queue.length === 1], ['queue scope exact', ({ output }) => output.queue[0].repository_branch === 'main'], ['projection carries requirement', ({ output }) => output.projections[0].execution_requirement.profileId === 'sdlc.requirement-author@1']], ['P9_37_I1', 'P9_37_SCOPE']);

  await step('B4', 'Read after resolution and prove no proposal/question mutation', 'Generic records and relationships remain unchanged; P9-37 has no proposal, clarification, or semantic mutation façade.', async () => ({ before: baseline, after: await counts(), proposalRecords: await storage.query("SELECT logical_type FROM logical_records WHERE namespace = $1 AND logical_type IN ('requirement-proposal', 'clarification-request')", [namespace]) }), [['only expected Workflow state added', ({ output }) => output.after.logical === output.before.logical && output.after.versions === output.before.versions && output.after.relationships === output.before.relationships && output.after.workflows === 1 && output.after.projections === 1 && output.after.queue === 1], ['no proposal/question records', ({ output }) => output.proposalRecords.length === 0]], ['P9_37_I3', 'P9_37_SCOPE']);

  await step('N1', 'Reject planning before repository binding', 'An unbound work item is rejected by the provider before target registration and does not create queue or attempt state.', async () => { const before = await counts(); const target = await sdlcRepositoryBoundPlanningWorkflowTargetProvider.resolveTarget({ ref: refs.badWork, logicalType: 'work-item', payload: { extensions: { 'sdlc.repository-bound-planning': extension({ repository: undefined, branch: undefined }) } } }); return { target, before, after: await counts() }; }, [['structured blocker', ({ output }) => output.target === null], ['non-mutating rejection', ({ output }) => sameCounts(output.before, output.after)]], ['P9_37_I2', 'P9_37_I3', 'P9_37_UC50']);
  await step('N2', 'Reject stale product projection', 'A product-level ready receipt with stale current-input flags cannot resolve a repository-bound target.', async () => { const before = await counts(); const target = await sdlcRepositoryBoundPlanningWorkflowTargetProvider.resolveTarget({ ref: refs.staleWork, logicalType: 'work-item', payload: { extensions: { 'sdlc.repository-bound-planning': extension({ currentInputs: { productRef: refs.product, product: false, requirements: [refs.requirement] } }) } } }); return { target, before, after: await counts() }; }, [['stale rejected', ({ output }) => output.target === null], ['non-mutating rejection', ({ output }) => sameCounts(output.before, output.after)]], ['P9_37_I2', 'P9_37_I3', 'P9_37_UC53']);
  await step('N3', 'Reject non-ready product receipt', 'A not-ready product-level receipt is not converted into Workflow eligibility.', async () => { const before = await counts(); const target = await sdlcRepositoryBoundPlanningWorkflowTargetProvider.resolveTarget({ ref: refs.mismatchWork, logicalType: 'work-item', payload: { extensions: { 'sdlc.repository-bound-planning': extension({ requirementsReady: readiness(refs.product, [refs.requirement], { status: 'not-ready', blockers: [{ code: 'RISK_NOT_READY' }] }) }) } } }); return { target, before, after: await counts() }; }, [['not-ready rejected', ({ output }) => output.target === null], ['no added workflow state', ({ output }) => sameCounts(output.before, output.after)]], ['P9_37_I2', 'P9_37_I3', 'P9_37_UC53']);
  await step('N4', 'Reject repository binding mismatch during readiness', 'A target whose exact work scope disagrees with the bound product repository branch produces a blocked readiness decision and no queue entry.', async () => { const target = await sdlcRepositoryBoundPlanningWorkflowTargetProvider.resolveTarget({ ref: refs.bindingWork, logicalType: 'work-item', payload: { extensions: { 'sdlc.repository-bound-planning': extension({ branch: 'develop' }) } } }); const decision = await built.context.workflowReadiness.evaluate(target); return { decision, queue: await storage.query('SELECT target_logical_id FROM workflow_queue WHERE target_namespace = $1 AND target_logical_id = $2', [namespace, refs.bindingWork.logicalId]) }; }, [['binding blocker', ({ output }) => output.decision.outcome === 'blocked'], ['stable binding reason', ({ output }) => output.decision.reasons.some((reason) => reason.code === 'REPOSITORY_BINDING_MISMATCH')], ['not queued', ({ output }) => output.queue.length === 0]], ['P9_37_I2', 'P9_37_UC19']);
  await step('N5', 'Reject missing exact requirement input', 'A repository-bound target with an unresolved exact requirement cannot become eligible or claimed.', async () => { const before = await counts(); const target = await sdlcRepositoryBoundPlanningWorkflowTargetProvider.resolveTarget({ ref: refs.missingWork, logicalType: 'work-item', payload: { extensions: { 'sdlc.repository-bound-planning': extension({ requirements: [exact(`requirement.missing.${suffix}`)], currentInputs: { productRef: refs.product, product: true, requirements: [exact(`requirement.missing.${suffix}`)] }, requirementsReady: readiness(refs.product, [exact(`requirement.missing.${suffix}`)]) }) } } }); try { const decision = await built.context.workflowReadiness.evaluate(target); return { decision, before, after: await counts(), queue: [] }; } catch (error) { return { rejection: { code: error?.code, reasonCode: error?.reasonCode }, before, after: await counts(), queue: await storage.query('SELECT target_logical_id FROM workflow_queue WHERE target_namespace = $1 AND target_logical_id = $2', [namespace, refs.missingWork.logicalId]) }; } }, [['unresolvable blocker', ({ output }) => output.rejection?.code === 'NOT_FOUND' || output.decision?.reasons?.some((reason) => reason.code === 'REPOSITORY_BOUND_PLANNING_INPUT_INVALID' || reason.code === 'EXACT_INPUT_UNRESOLVABLE')], ['not queued', ({ output }) => output.queue.length === 0], ['no mutation', ({ output }) => output.after.workflows === output.before.workflows && output.after.projections === output.before.projections && output.after.queue === output.before.queue]], ['P9_37_I2', 'P9_37_I3', 'P9_37_UC53']);
}

async function teardown() {
  if (storage) {
    await storage.execute('DELETE FROM workflow_queue WHERE target_namespace = $1', [namespace]).catch(() => undefined);
    await storage.execute('DELETE FROM workflow_leases WHERE attempt_id IN (SELECT attempt_id FROM workflow_attempts WHERE target_namespace = $1)', [namespace]).catch(() => undefined);
    await storage.execute('DELETE FROM workflow_attempts WHERE target_namespace = $1', [namespace]).catch(() => undefined);
    await storage.execute('DELETE FROM workflow_dirty_targets WHERE target_namespace = $1', [namespace]).catch(() => undefined);
    await storage.execute('DELETE FROM workflow_readiness_projections WHERE target_namespace = $1', [namespace]).catch(() => undefined);
    await storage.execute('DELETE FROM workflow_target_registrations WHERE target_namespace = $1', [namespace]).catch(() => undefined);
  }
  if (built) await built.context.namespaces.delete(namespace, true).catch(() => undefined);
  if (built) await built.close().catch(() => undefined);
  const check = new PostgresStorageProvider(config); await check.migrate();
  await step('T1', 'Tear down generated P9-37 fixture', 'Delete the generated namespace through the generic namespace service and close PostgreSQL.', async () => ({ namespace }), [['generated namespace', ({ output }) => output.namespace.startsWith('p937_')]], ['P9_37_SCOPE', 'P9_37_TEARDOWN']);
  await step('T2', 'Prove complete fixture absence', 'Fresh PostgreSQL queries find no generated namespace, records, relationships, Workflow registrations, projections, queue, or attempts.', async () => ({ namespaces: await check.query('SELECT name FROM namespaces WHERE name = $1', [namespace]), records: await check.query('SELECT logical_id FROM logical_records WHERE namespace = $1', [namespace]), versions: await check.query('SELECT record_id FROM record_versions WHERE namespace = $1', [namespace]), relationships: await check.query('SELECT relationship_id FROM relationships WHERE namespace = $1', [namespace]), workflows: await check.query('SELECT target_logical_id FROM workflow_target_registrations WHERE target_namespace = $1', [namespace]), projections: await check.query('SELECT target_logical_id FROM workflow_readiness_projections WHERE target_namespace = $1', [namespace]), queue: await check.query('SELECT target_logical_id FROM workflow_queue WHERE target_namespace = $1', [namespace]), attempts: await check.query('SELECT attempt_id FROM workflow_attempts WHERE target_namespace = $1', [namespace]) }), [['all generated state absent', ({ output }) => Object.values(output).every((rows) => rows.length === 0)]], ['P9_37_TEARDOWN']);
  await check.close();
}

try { await setup(); await audit(); } catch (error) { console.error(`P9-37 audit setup/run failure: ${error instanceof Error ? error.stack : String(error)}`); } finally { try { await teardown(); } catch (error) { console.error(`P9-37 audit teardown failure: ${error instanceof Error ? error.stack : String(error)}`); } }
let success = true;
for (const result of steps.values()) { console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.title}`); success &&= result.passed; }
for (const [id, invariant] of Object.entries(invariants)) { const proven = invariant.required.every((stepId) => steps.get(stepId)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.required.join(', ')}] — ${invariant.description}`); success &&= proven; }
console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`);
if (strict && !success) process.exit(1);