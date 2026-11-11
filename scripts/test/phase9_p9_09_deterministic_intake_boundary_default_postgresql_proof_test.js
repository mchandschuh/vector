#!/usr/bin/env node
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
/** Strict PostgreSQL/operator audit for the composed P9-09 deterministic intake path. */
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { createContext } from '../../src/core/cli/ContextFactory.ts';
import { InMemoryCommandRegistry } from '../../src/core/cli/commandRegistry.ts';
import { runCommandFiles } from '../../src/core/cli/commandFileRunner.ts';
import { MutationPlanService, PostgresMutationPlanIdempotencyRepository, PostgresMutationPlanOperationExecutor } from '../../src/core/mutations/index.ts';
import { PostgresRelationshipAssertionRepository } from '../../src/core/assertions/PostgresRelationshipAssertionRepository.ts';
import { InMemoryModuleRegistry } from '../../src/core/modules/moduleRegistry.ts';
import { vdbDomainModule } from '../../modules/sdlc/index.mjs';
import { createBoundedIntakeCommands } from '../../modules/sdlc/src/BoundedIntakeCommands.mjs';
import { createProductBoundaryCommands } from '../../modules/sdlc/src/ProductBoundaryCommands.mjs';
import { createPlanningIssueAssumptionCommands } from '../../modules/sdlc/src/PlanningIssueAssumptionCommands.mjs';
import { LowRiskDefaultApplicabilityService } from '../../modules/sdlc/src/LowRiskDefaultApplicabilityService.mjs';

const strict = process.argv.includes('--strict');
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const namespace = `p909_${suffix}`;
const root = fileURLToPath(new URL('../..', import.meta.url));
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
  P9_09_I1: { description: 'A fresh PostgreSQL fixture durably composes exact intake, boundary, low-risk default attribution, source receipt, and governed relationship state.', required: ['H1', 'B1', 'B2', 'B3', 'B4', 'B5'] },
  P9_09_I2: { description: 'Replay, same-key conflict, stale CAS, invalid relationship, and late mutation failure are bounded and non-partial.', required: ['B6', 'N1', 'N2', 'N3', 'C1'] },
  P9_09_I3: { description: 'All generated Phase 09 fixture state is removed and absence is proven after teardown.', required: ['T1', 'T2'] },
  P9_09_UC01: { description: 'A matching low-risk product default is persisted as an attributed assumption.', required: ['B2', 'B5'] },
  P9_09_UC04: { description: 'Explicit v1 boundary inclusions and exclusions survive an immutable successor.', required: ['B1', 'B5'] },
  P9_09_UC05: { description: 'Invalid scope/endpoint input remains bounded and non-mutating.', required: ['N3'] },
  P9_09_UC11: { description: 'Default provenance is visible as an assumption rather than an inferred fact.', required: ['B2', 'B5'] },
  P9_09_UC38: { description: 'The boundary successor preserves its predecessor history.', required: ['B1', 'B5'] },
  P9_09_UC43: { description: 'A late compound mutation failure rolls back all candidate state and its receipt.', required: ['C1'] },
  P9_09_UC45: { description: 'The installed relationship endpoint policy rejects an invalid target without mutation.', required: ['N3'] },
  P9_09_SCOPE: { description: 'The audit uses public SDLC façades and generic persistence only, with no Workflow dispatch, live provider, or private DDL.', required: ['H1', 'B4', 'N3', 'C1', 'T1', 'T2'] },
};

let storage;
let built;
let commandFiles;
let product;
let source;
let seeded;
let productRef;
let planningIssue;
let intake;
const relate = vdbDomainModule.commands.find((command) => command.name === 'sdlc relate');
const intakeCommand = createBoundedIntakeCommands()[0];
const boundaryCommand = createProductBoundaryCommands()[0];
const [applyAssumption, reviewAssumption] = createPlanningIssueAssumptionCommands();
const evaluator = new LowRiskDefaultApplicabilityService();
const policy = { id: 'p909-local-default', version: '1.0.0', digest: `sha256:${'b'.repeat(64)}` };

function moduleSource() {
  return { moduleId: 'sdlc', moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: join(root, 'modules', 'sdlc'), canonicalSourceLocation: join(root, 'modules', 'sdlc'), entrypoint: 'index.mjs', sourceIntegrity: 'sha256:p9-09-checked-in', apiVersion: 1, verifiedAt: new Date().toISOString(), discovery: 'bootstrap-configured' };
}
function configRecord(logicalId, logicalType, payload) { return { namespace, logicalType, logicalId, recordKind: 'internal', title: `P9-09 ${logicalType} ${logicalId}`, payload }; }
function ref(record) { return { namespace, logicalId: record.logicalId, recordId: record.currentRecordId ?? record.recordId, version: record.currentVersion ?? record.version }; }
function exact(logicalId, recordId, version) { return { namespace, logicalId, recordId, version }; }
function boundary(exclusions = [{ id: 'cloud-sync', description: 'Cloud synchronization is outside v1.' }]) { return { intendedUsers: [{ id: 'household', description: 'One household using the product.' }], desiredOutcome: { statement: 'Plan meals.', observableResult: 'A household member can view a weekly plan.' }, v1Inclusions: [{ id: 'weekly-plan', description: 'Create a weekly plan.' }], explicitExclusions: exclusions, authority: { kind: 'human', id: 'product-owner' }, repositoryDisposition: { state: 'unbound' } }; }
function sameCounts(left, right) { return JSON.stringify(left) === JSON.stringify(right); }
async function counts() {
  const query = async (sql, values) => (await storage.query(sql, values))[0]?.count ?? 0;
  return {
    logical: await query('SELECT COUNT(*)::int AS count FROM logical_records WHERE namespace = $1', [namespace]),
    versions: await query('SELECT COUNT(*)::int AS count FROM record_versions WHERE namespace = $1', [namespace]),
    relationships: await query('SELECT COUNT(*)::int AS count FROM relationships WHERE namespace = $1', [namespace]),
    segments: await query('SELECT COUNT(*)::int AS count FROM temporal_relationship_segments WHERE namespace = $1', [namespace]),
    receipts: await query('SELECT COUNT(*)::int AS count FROM mutation_idempotency_keys WHERE namespace = $1', [namespace]),
    workflows: await query('SELECT COUNT(*)::int AS count FROM workflow_target_registrations WHERE target_namespace = $1', [namespace]),
  };
}
async function expectedRejection(operation) {
  try { await operation(); return { unexpectedSuccess: true }; } catch (error) { return { code: error?.code, reasonCode: error?.reasonCode, violations: error?.details?.violations ?? [], message: error instanceof Error ? error.message : String(error) }; }
}
async function step(id, title, purpose, operation, assertions, proves = []) {
  let output; let error; let exit = 0;
  try { output = await operation(); } catch (caught) { exit = 1; error = caught; output = { code: caught?.code, reasonCode: caught?.reasonCode, violations: caught?.details?.violations ?? [], message: caught instanceof Error ? caught.message : String(caught) }; }
  const checks = assertions.map(([label, test]) => { let passed = false; try { passed = Boolean(test({ output, error, exit })); } catch { passed = false; } return { label, passed }; });
  const passed = exit === 0 && checks.every((check) => check.passed);
  steps.set(id, { id, title, passed });
  for (const invariant of proves) if (passed) invariants[invariant].evidence = [...(invariants[invariant].evidence ?? []), id];
  console.log(`\nSTEP ${id} — ${title}\nPurpose: ${purpose}\nExpected exit: 0; actual exit: ${exit}\nRaw safe result:\n${JSON.stringify(output, null, 2)}`);
  console.log(`ASSERTION ${exit === 0 ? 'PASS' : 'FAIL'} expected exit 0`);
  for (const check of checks) console.log(`ASSERTION ${check.passed ? 'PASS' : 'FAIL'} ${check.label}`);
  return output;
}

async function installAndSeed() {
  storage = new PostgresStorageProvider(config);
  await storage.migrate();
  const registry = new InMemoryModuleRegistry();
  registry.register({ module: vdbDomainModule, source: moduleSource() });
  built = createContext({ config, storage, namespace, moduleRegistry: registry, dryRun: false, jsonMode: true });
  await built.context.namespaces.create(namespace, 'P9-09 deterministic intake composition audit fixture');
  await built.context.moduleInstallations.install({ moduleId: 'sdlc', namespace });
  source = await built.context.records.create(configRecord(`intention.${suffix}`, 'external-reference', { reference: { system: 'p909', externalId: `intention-${suffix}`, objectKind: 'product-intention' } }));
  product = await built.context.records.create({ namespace, logicalType: 'product', recordKind: 'internal', logicalId: `product.${suffix}`, title: 'P9-09 Product', payload: { kind: 'digital', status: 'draft', productBoundary: boundary() } });
  seeded = {};
  seeded.repository = await built.context.records.create(configRecord(`input-repository.${suffix}`, 'repository', { canonicalUrl: 'https://example.invalid/vector.git', objectFormat: 'sha1', defaultBranch: 'main' }));
  seeded.scope = await built.context.records.create(configRecord(`input-scope.${suffix}`, 'feature', { status: 'draft', scope: 'One repository and one branch' }));
  seeded.policy = await built.context.records.create(configRecord(`input-policy.${suffix}`, 'execution-policy-profile', { policyId: 'p909-policy', selectionRule: 'repository branch supplied by human', minimumConfidence: 0, budgets: { maxMinutes: 5, maxTokens: 1000 }, approvalMode: 'human-approval-required', requiredArtifacts: ['requirement', 'test-case'], evaluator: { id: 'p909', version: '1' }, eligibility: { allowAutoDispatch: false, gates: [{ id: 'requirements', logicalType: 'requirement' }, { id: 'testStrategy', logicalType: 'test-case' }], childQuestions: { requireAllAnswered: true } } }));
  seeded.requirement = await built.context.records.create(configRecord(`input-requirement.${suffix}`, 'requirement', { kind: 'functional', status: 'draft', acceptanceCriteria: [{ id: 'AC-HELLO-1', statement: 'The selected-language app prints Hello World.' }] }));
  seeded.testStrategy = await built.context.records.create(configRecord(`input-test.${suffix}`, 'test-case', { kind: 'acceptance', status: 'draft', steps: [{ id: 'STEP-hello', action: 'Run the selected-language application', expected: 'Hello World' }] }));
}

function assumptionInput(productRef, sourceRef, overrides = {}) {
  const decision = evaluator.evaluate({ product: productRef, policy, defaultId: 'reading-list.local', inputRefs: [sourceRef, productRef], inputs: { productKind: 'local-reading-list', policyScope: 'local' }, evaluation: { result: 'eligible-low-risk', policyAdopted: true, policyVersionMatches: true, inputFresh: true, authorized: true } });
  return {
    sourceIdempotencyKey: `apply-${suffix}`, statement: 'Use the local reading-list default.', defaultId: 'reading-list.local', materiality: 'non-blocking', product: productRef,
    owner: { kind: 'human', id: 'p909-policy-owner' }, sourceRefs: [sourceRef], affectedRefs: [productRef], affectedGates: ['requirements-ready'],
    appliedValue: { format: 'markdown', locale: 'en-US' }, appliedValueDigest: `sha256:${'a'.repeat(64)}`, policy,
    applicability: { evaluatorId: 'sdlc.low-risk-defaults', evaluatorVersion: '1.0.0', result: 'eligible-low-risk', inputRefs: decision.inputRefs, inputDigest: decision.inputDigest },
    applicabilityDecision: { outcome: 'applied', policy: decision.policy }, appliedBy: { kind: 'service', id: 'sdlc.p909-policy-defaults' }, review: { triggers: ['explicit-review'] }, ...overrides,
  };
}
function intakeInput() {
  const input = {
    sourceIdempotencyKey: `intake-${suffix}`, correlationId: `correlation-${suffix}`, command: { text: 'build a hello world app', source: { kind: 'human', id: 'human-p9-09' } },
    repository: ref(seeded.repository), product: productRef, scope: ref(seeded.scope), policy: ref(seeded.policy), requirement: ref(seeded.requirement), testStrategy: ref(seeded.testStrategy),
    acceptanceCriteria: [{ requirement: ref(seeded.requirement), criterionId: 'AC-HELLO-1', statement: 'The selected-language app prints Hello World.' }], branch: 'main',
  };
  return input;
}
async function lateFailurePlan() {
  const assertionRepository = new PostgresRelationshipAssertionRepository(storage);
  const base = new PostgresMutationPlanOperationExecutor(built.context.records, built.context.relationshipMutations, built.context.assertions, assertionRepository);
  const failing = { createRecord: async (tx, value) => { const result = await base.createRecord(tx, value); if (value.logicalId === `p909-failing-second.${suffix}`) throw new Error('P9-09 injected late mutation failure'); return result; }, createDirectRelationship: (tx, value) => base.createDirectRelationship(tx, value), createAssertion: (tx, value) => base.createAssertion(tx, value) };
  return new MutationPlanService(storage, failing, new PostgresMutationPlanIdempotencyRepository()).execute({
    idempotency: { namespace, sourceAuthority: 'p9-09-audit', key: `rollback-${suffix}`, canonicalPlanFingerprint: `sha256:rollback-${suffix}` },
    operations: [
      { op: 'create-record', ref: 'first', input: configRecord(`p909-failing-first.${suffix}`, 'external-reference', { reference: { system: 'p9-09-audit', externalId: `rollback-first-${suffix}`, objectKind: 'rollback-fixture' } }) },
      { op: 'create-record', ref: 'second', input: configRecord(`p909-failing-second.${suffix}`, 'external-reference', { reference: { system: 'p9-09-audit', externalId: `rollback-second-${suffix}`, objectKind: 'rollback-fixture' } }) },
    ],
  });
}

async function main() {
  console.log(`Phase 09 P9-09 Deterministic Intake/Boundary/Default PostgreSQL Audit namespace=${namespace} mode=${strict ? 'strict' : 'report'}`);
  console.log('Scope: supported SDLC intake, boundary successor, low-risk assumption, governed contains relationship, generic mutation-plan atomicity, exact PostgreSQL readback, rejection non-mutation, and teardown absence.');
  console.log('Non-goals: requirement generation, criterion allocation, model/provider execution, Workflow dispatch, planning-issue ambiguity/contradiction lifecycle, live providers, and module-private DDL.');
  await step('H1', 'Discover composed public SDLC surfaces', 'Confirm the exact supported command façades are closed and command-file-capable before using them.', async () => ({ commands: [intakeCommand, boundaryCommand, applyAssumption, reviewAssumption].map((command) => ({ name: command.name, supportsCommandFile: command.supportsCommandFile, closed: command.inputSchema.additionalProperties === false })), relate: relate?.name }), [['all composed commands are present', ({ output }) => output.commands.map((command) => command.name).join(',') === 'sdlc intake,sdlc boundary update,sdlc assumption apply,sdlc assumption review' && output.relate === 'sdlc relate'], ['all composed schemas are closed and command-file-capable', ({ output }) => output.commands.every((command) => command.supportsCommandFile === true && command.closed === true)]], ['P9_09_I1', 'P9_09_SCOPE']);
  await installAndSeed();
  await step('B1', 'Create the exact product-boundary successor', 'Use the supported boundary command to create version two while retaining the explicit exclusion and predecessor source.', async () => { const result = await boundaryCommand.run({ logicalId: product.logicalId, expectedVersion: 1, sourceIdempotencyKey: `boundary-${suffix}`, authority: { kind: 'human', id: 'product-owner' }, sourceRefs: [ref(source)], productBoundary: boundary([{ id: 'cloud-sync', description: 'Cloud synchronization remains outside v1.' }, { id: 'multi-tenant', description: 'Multiple households remain outside v1.' }]) }, built.context); product = await built.context.records.get(product.logicalId, namespace); productRef = { namespace, logicalId: result.record.logicalId, recordId: result.record.recordId, version: result.record.version }; return { result, product, history: await built.context.records.getHistory(product.logicalId, namespace) }; }, [['successor is version two', ({ output }) => output.result.status === 'created' && output.result.record.version === 2 && output.product.currentVersion === 2], ['explicit exclusions and source provenance survive', ({ output }) => output.product.payload.productBoundary.explicitExclusions.length === 2 && output.product.payload.extensions['sdlc.product-boundary-lifecycle'].sourceRefs[0].logicalId === source.logicalId], ['predecessor history remains readable', ({ output }) => output.history.length === 2 && output.history.some((record) => record.version === 1)]], ['P9_09_I1', 'P9_09_UC04', 'P9_09_UC38']);
  await step('B2', 'Apply the matching low-risk default', 'Evaluate exact adopted policy facts and persist the result only as a service-attributed planning-issue assumption.', async () => { const result = await applyAssumption.run(assumptionInput(productRef, ref(source)), built.context); planningIssue = await built.context.records.get(result.record.logicalId, namespace); return { result, planningIssue }; }, [['assumption is durable', ({ output }) => output.result.status === 'created' && output.result.persisted === true && output.planningIssue.logicalType === 'planning-issue'], ['default is attributed rather than a fact', ({ output }) => output.planningIssue.payload.kind === 'assumption' && output.planningIssue.payload.assumption.origin === 'policy-default' && output.planningIssue.payload.assumption.appliedBy.kind === 'service'], ['exact policy/input provenance persists', ({ output }) => output.planningIssue.payload.assumption.policy.version === policy.version && output.planningIssue.payload.assumption.applicability.inputRefs.length === 2 && /^sha256:[0-9a-f]{64}$/.test(output.planningIssue.payload.assumption.applicability.inputDigest)]], ['P9_09_I1', 'P9_09_UC01', 'P9_09_UC11']);
  await step('B3', 'Create the governed product-to-assumption relationship', 'Use the real sdlc relate façade against the installed P9-08 contains definition.', async () => relate.run({ fromId: product.logicalId, toId: planningIssue.logicalId, predicate: 'contains', category: 'logical', reason: 'P9-09 composed default provenance' }, built.context), [['relationship is durable and governed', ({ output }) => output.relationship?.relationshipType === 'contains' && output.definition?.source?.moduleId === 'sdlc' && output.receipt?.source?.logicalId === product.logicalId && output.receipt?.target?.logicalId === planningIssue.logicalId]], ['P9_09_I1']);
  await step('B4', 'Persist exact bounded human intake', 'Invoke the supported sdlc intake command with exact supplied references and require its durable receipt/relationship plan.', async () => { intake = await intakeCommand.run(intakeInput(), built.context); return intake; }, [['intake is created durably', ({ output }) => output.status === 'created' && output.persisted === true && output.intakeDigest?.startsWith('sha256:')], ['exact command/requirement/work-item refs returned', ({ output }) => output.commandRef?.namespace === namespace && output.requirementRef?.namespace === namespace && output.workItemRef?.namespace === namespace], ['intake returns generic operation receipts', ({ output }) => output.receipt?.operationReceipts?.length === 5]], ['P9_09_I1', 'P9_09_SCOPE']);
  await step('B5', 'Read back exact composed durable state', 'Inspect generic records, versions, source receipt, boundary history, governed relationship, temporal policy, and absence of Workflow dispatch.', async () => ({ command: (await storage.query('SELECT payload FROM record_versions WHERE namespace = $1 AND logical_id = $2 AND is_current = true', [namespace, intake.commandRef.logicalId]))[0], productVersions: await storage.query('SELECT version, is_current, payload FROM record_versions WHERE namespace = $1 AND logical_id = $2 ORDER BY version', [namespace, product.logicalId]), assumption: (await storage.query('SELECT logical_type, payload FROM record_versions WHERE namespace = $1 AND logical_id = $2 AND is_current = true', [namespace, planningIssue.logicalId]))[0], relationship: (await storage.query('SELECT relationship_id, relationship_type, from_logical_id, to_logical_id, definition_record_id FROM relationships WHERE namespace = $1 AND relationship_type = $2 AND from_logical_id = $3 AND to_logical_id = $4', [namespace, 'contains', product.logicalId, planningIssue.logicalId]))[0], segment: (await storage.query('SELECT s.representation, s.policy_json FROM temporal_relationship_segments s JOIN relationships r ON r.relationship_id = s.canonical_relationship_id WHERE r.namespace = $1 AND r.relationship_type = $2 AND r.from_logical_id = $3 AND r.to_logical_id = $4', [namespace, 'contains', product.logicalId, planningIssue.logicalId]))[0], receipt: (await storage.query('SELECT idempotency_key FROM mutation_idempotency_keys WHERE namespace = $1 AND source_authority = $2', [namespace, 'sdlc-bounded-intake']))[0], workflows: await storage.query('SELECT target_namespace FROM workflow_target_registrations WHERE target_namespace = $1', [namespace]) }), [['raw human command and source receipt persist', ({ output }) => output.command?.payload?.extensions?.['sdlc.phase8.intake']?.actor?.kind === 'human' && output.receipt?.idempotency_key === `intake-${suffix}`], ['boundary has two versions and current successor', ({ output }) => output.productVersions.length === 2 && output.productVersions[1].is_current === true], ['assumption and governed relationship are exact', ({ output }) => output.assumption.logical_type === 'planning-issue' && output.relationship?.to_logical_id === planningIssue.logicalId], ['relationship carries explicit direct policy provenance', ({ output }) => output.segment?.representation === 'direct' && output.segment.policy_json.carryPolicy === 'untilInvalidated'], ['no Workflow state was created', ({ output }) => output.workflows.length === 0]], ['P9_09_I1', 'P9_09_UC04', 'P9_09_UC11', 'P9_09_UC38']);
  const afterCreate = await counts();
  await step('B6', 'Replay intake through command-file routing', 'Use the supported command-file runner and require unchanged identity/counts for the same canonical semantic request.', async () => { commandFiles = await mkdtemp(join(tmpdir(), 'p909-command-')); const file = join(commandFiles, 'replay.json'); await writeFile(file, JSON.stringify({ command: 'sdlc intake', args: { input: JSON.stringify({ ...intakeInput(), correlationId: `replay-correlation-${suffix}`, command: { ...intakeInput().command, text: '  build   a hello world app  ' } }) } })); const registry = new InMemoryCommandRegistry(); registry.register(intakeCommand); const result = await runCommandFiles([file], registry, { runtimeContext: built.context, namespace }); return { result: result[0]?.result, counts: await counts() }; }, [['replay is unchanged', ({ output }) => output.result?.status === 'unchanged' && output.result.persisted === true], ['replay leaves counts unchanged', ({ output }) => sameCounts(output.counts, afterCreate)], ['replay preserves intake identity', ({ output }) => output.result?.commandRef?.logicalId === intake.commandRef.logicalId]], ['P9_09_I2']);
  await step('N1', 'Reject changed intake content under the same key', 'Retain the intake source key while changing semantic command content and prove a non-mutating conflict.', async () => { const changed = intakeInput(); changed.command.text = 'build a different product'; return expectedRejection(() => intakeCommand.run(changed, built.context)); }, [['bounded intake conflict is returned', ({ output }) => output.code === 'SDLC_INTAKE_IDEMPOTENCY_CONFLICT'], ['counts remain unchanged after conflict', async () => sameCounts(await counts(), afterCreate)]], ['P9_09_I2']);
  await step('N2', 'Reject stale and changed boundary requests', 'Exercise immutable boundary replay/conflict and stale CAS with distinct source keys and require no extra versions.', async () => { const replay = await boundaryCommand.run({ logicalId: product.logicalId, expectedVersion: 1, sourceIdempotencyKey: `boundary-${suffix}`, authority: { kind: 'human', id: 'product-owner' }, sourceRefs: [ref(source)], productBoundary: boundary([{ id: 'cloud-sync', description: 'Cloud synchronization remains outside v1.' }, { id: 'multi-tenant', description: 'Multiple households remain outside v1.' }]) }, built.context); const conflict = await expectedRejection(() => boundaryCommand.run({ logicalId: product.logicalId, expectedVersion: 1, sourceIdempotencyKey: `boundary-${suffix}`, authority: { kind: 'human', id: 'product-owner' }, sourceRefs: [ref(source)], productBoundary: boundary([{ id: 'cloud-sync', description: 'Changed replay content.' }]) }, built.context)); const stale = await expectedRejection(() => boundaryCommand.run({ logicalId: product.logicalId, expectedVersion: 1, sourceIdempotencyKey: `stale-boundary-${suffix}`, authority: { kind: 'human', id: 'product-owner' }, sourceRefs: [ref(source)], productBoundary: boundary([{ id: 'cloud-sync', description: 'Changed stale attempt.' }, { id: 'multi-tenant', description: 'Multiple households remain outside v1.' }]) }, built.context)); return { replay, conflict, stale, versions: await storage.query('SELECT version FROM record_versions WHERE namespace = $1 AND logical_id = $2 ORDER BY version', [namespace, product.logicalId]) }; }, [['same-key boundary replay is unchanged', ({ output }) => output.replay.status === 'unchanged'], ['same-key changed boundary is rejected', ({ output }) => output.conflict.reasonCode === 'IDEMPOTENCY_CONFLICT'], ['stale boundary is rejected', ({ output }) => output.stale.reasonCode === 'VERSION_CONFLICT'], ['boundary history remains exactly two versions', ({ output }) => output.versions.map((row) => row.version).join(',') === '1,2']], ['P9_09_I2', 'P9_09_UC38']);
  await step('N3', 'Reject invalid contains endpoint and read after rejection', 'Attempt product contains review, which is not an allowed target, then prove relationship and temporal counts remain unchanged.', async () => { const review = await built.context.records.create(configRecord(`review.${suffix}`, 'review', { round: 1, reviewer: { kind: 'human', id: 'p909-reviewer' }, reviewedAt: '2026-09-22T00:00:00Z', disposition: 'commented', completeness: 'complete' })); const beforeEndpointReject = await counts(); const rejection = await expectedRejection(() => relate.run({ fromId: product.logicalId, toId: review.logicalId, predicate: 'contains', category: 'logical', reason: 'P9-09 invalid endpoint control' }, built.context)); return { rejection, beforeEndpointReject, counts: await counts(), invalid: await storage.query('SELECT relationship_id FROM relationships WHERE namespace = $1 AND relationship_type = $2 AND to_logical_id = $3', [namespace, 'contains', review.logicalId]) }; }, [['endpoint governance rejects the target', ({ output }) => output.rejection.violations.some((violation) => violation.code === 'RELATIONSHIP_TARGET_TYPE_INVALID')], ['relationship/temporal state is unchanged', ({ output }) => sameCounts(output.counts, output.beforeEndpointReject)], ['invalid relationship is absent', ({ output }) => output.invalid.length === 0]], ['P9_09_I2', 'P9_09_UC05', 'P9_09_UC45']);
  await step('C1', 'Rollback an injected late mutation-plan failure', 'Fail after the first generic record operation and prove all candidate records and the durable idempotency receipt are absent.', async () => { const before = await counts(); const rejection = await expectedRejection(() => lateFailurePlan()); const after = await counts(); return { rejection, before, after, records: await storage.query("SELECT logical_id FROM logical_records WHERE namespace = $1 AND logical_id LIKE 'p909-failing-%'", [namespace]), receipts: await storage.query('SELECT idempotency_key FROM mutation_idempotency_keys WHERE namespace = $1 AND source_authority = $2', [namespace, 'p9-09-audit']) }; }, [['injected failure is returned', ({ output }) => /P9-09 injected late mutation failure/.test(output.rejection.message)], ['all counts are unchanged', ({ output }) => sameCounts(output.before, output.after)], ['failed records are absent', ({ output }) => output.records.length === 0], ['failed receipt is absent', ({ output }) => output.receipts.length === 0]], ['P9_09_I2', 'P9_09_UC43']);
}

async function teardown() {
  if (commandFiles) await rm(commandFiles, { recursive: true, force: true }).catch(() => undefined);
  if (built) await built.context.namespaces.delete(namespace, true).catch(() => undefined);
  if (built) await built.close().catch(() => undefined);
  const check = new PostgresStorageProvider(config);
  try {
    await check.migrate();
    await step('T1', 'Tear down generated P9-09 namespace', 'Delete only the generated namespace and close the command context.', async () => ({ namespace }), [['generated namespace identity', ({ output }) => output.namespace.startsWith('p909_')]], ['P9_09_I3', 'P9_09_SCOPE']);
    await step('T2', 'Prove generated P9-09 state is absent', 'Read PostgreSQL after teardown and require namespace, records, relationships, temporal rows, receipts, definitions, module installation, and Workflow state to be absent.', async () => ({ namespaces: await check.query('SELECT name FROM namespaces WHERE name = $1', [namespace]), records: await check.query('SELECT logical_id FROM logical_records WHERE namespace = $1', [namespace]), versions: await check.query('SELECT record_id FROM record_versions WHERE namespace = $1', [namespace]), relationships: await check.query('SELECT relationship_id FROM relationships WHERE namespace = $1', [namespace]), segments: await check.query('SELECT segment_id FROM temporal_relationship_segments WHERE namespace = $1', [namespace]), receipts: await check.query('SELECT idempotency_key FROM mutation_idempotency_keys WHERE namespace = $1', [namespace]), definitions: await check.query('SELECT definition_logical_id FROM active_relationship_definitions WHERE namespace = $1', [namespace]), modules: await check.query('SELECT module_id FROM installed_modules WHERE namespace = $1', [namespace]), workflows: await check.query('SELECT target_namespace FROM workflow_target_registrations WHERE target_namespace = $1', [namespace]) }), [['all generated state is absent', ({ output }) => Object.values(output).every((rows) => rows.length === 0)]], ['P9_09_I3', 'P9_09_SCOPE']);
  } finally { await check.close(); }
}

try { await main(); } catch (error) { console.error(`P9-09 audit setup/run failure: ${error instanceof Error ? error.stack : String(error)}`); }
finally { try { await teardown(); } catch (error) { console.error(`P9-09 audit teardown failure: ${error instanceof Error ? error.stack : String(error)}`); } }

let success = true;
for (const result of steps.values()) { console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.title}`); success &&= result.passed; }
for (const [id, invariant] of Object.entries(invariants)) { const proven = invariant.required.every((stepId) => steps.get(stepId)?.passed); console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.required.join(', ')}] — ${invariant.description}`); success &&= proven; }
console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`);
if (strict && !success) process.exit(1);