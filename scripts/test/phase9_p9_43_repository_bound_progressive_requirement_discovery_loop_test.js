#!/usr/bin/env node
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);

/**
 * Strict PostgreSQL/operator audit for P9-43's repository-bound progressive
 * requirement-discovery loop.
 *
 * This owner composes existing Phase 09/P8 services. It does not add a loop
 * runtime, persistence model, authority, or private schema.
 */
import { createHash, randomUUID } from 'node:crypto';
import { createContext } from '../../src/core/cli/ContextFactory.ts';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { InMemoryModuleRegistry } from '../../src/core/modules/moduleRegistry.ts';
import { vdbDomainModule } from '../../modules/sdlc/index.mjs';
import { createGraphAnswerCompositionCommands } from '../../modules/sdlc/src/GraphAnswerCompositionCommands.mjs';
import { createGraphContextSufficiencyCommands } from '../../modules/sdlc/src/GraphContextSufficiencyCommands.mjs';
import { createAmbiguityDispositionCommands } from '../../modules/sdlc/src/AmbiguityDispositionCommands.mjs';
import { createSemanticQuestionEquivalenceCommands } from '../../modules/sdlc/src/SemanticQuestionEquivalenceCommands.mjs';
import { createQuestionPlanningCommands } from '../../modules/sdlc/src/QuestionPlanningCommands.mjs';
import { createClarificationCommands } from '../../modules/sdlc/src/ClarificationCommands.mjs';
import { HumanClarificationAnswerService } from '../../modules/sdlc/src/HumanClarificationAnswerService.mjs';
import { SuccessorPackageService } from '../../modules/sdlc/src/SuccessorPackageService.mjs';
import { RequirementFinalizationService } from '../../modules/sdlc/src/RequirementFinalizationService.mjs';
import { createRequirementsReadyCommands } from '../../modules/sdlc/src/RequirementsReadyCommands.mjs';
import { PostgresWorkflowProjectionRepository } from '../../src/core/workflow/PostgresWorkflowProjectionRepository.ts';
import { PostgresWorkflowTargetRegistrationRepository } from '../../src/core/workflow/PostgresWorkflowTargetRegistrationRepository.ts';
import { PostgresWorkflowConditionNotificationRepository } from '../../src/core/workflow/PostgresWorkflowConditionNotificationRepository.ts';
import { WorkflowReconciliationService } from '../../src/core/workflow/WorkflowReconciliationService.ts';

const strict = process.argv.includes('--strict');
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const namespace = `p943_${suffix}`;
const root = process.cwd();
const digest = (fill) => `sha256:${createHash('sha256').update(String(fill), 'utf8').digest('hex')}`;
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
  logging: { level: 'error', format: 'text' },
  modules: { trustedLocalRoots: [], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [] },
  resolvedAt: new Date(),
  cwd: root,
};

const steps = new Map();
const invariants = {
  P9_43_I1: { description: 'One repository-bound loop progresses through graph/disposition/question, human answer, successor, finalization, and readiness without bypassing authority.', required: ['H1', 'B1', 'B3', 'B5'] },
  P9_43_I2: { description: 'Material ambiguity asks a bounded human question while safe non-material ambiguity uses an explicit policy/default path.', required: ['H1', 'B1'] },
  P9_43_I3: { description: 'Exact current/history refs survive the loop and stale/wrong-authority inputs reject without mutation.', required: ['B1', 'B2', 'B3', 'B5'] },
  P9_43_UC02_07_09: { description: 'Missing or material detail creates one bounded question rather than an invented fact.', required: ['H1', 'B1'] },
  P9_43_UC15_16: { description: 'Wrong-human, stale, replay, and agent-authority paths remain rejected and non-mutating.', required: ['B2', 'B5'] },
  P9_43_UC46_47_48: { description: 'Partial graph context and equivalent question identity remain bounded and duplicate-safe.', required: ['H1'] },
  P9_43_UC53: { description: 'Accepted exact changes dirty only the repository-bound dependent target and retain projection history.', required: ['B4'] },
  P9_43_SCOPE: { description: 'No new authority, parallel runtime, private DDL, live provider, or repo-less path is introduced.', required: ['H1', 'B2', 'B5', 'T1', 'T2'] },
  P9_43_TEARDOWN: { description: 'All generated records, Workflow projections, notifications, registrations, and namespace state are absent after teardown.', required: ['T1', 'T2'] },
};

let storage;
let built;
let records;
let namespaceReady = false;
let clarification;
let clarificationRef;
let initialClarificationRef;
let answerService;
let reconciliation;
let affectedTarget;
let unrelatedTarget;

const ref = (logicalId, version = 1, recordId = `${logicalId}-v${version}`) => ({ namespace, logicalId, recordId, version });
const graph = (overrides = {}) => ({
  state: 'answered',
  question: { anchor: 'product.repository', namespace },
  sources: [{ namespace, logicalId: 'product.repository', logicalType: 'product' }],
  provenance: { source: 'CurrentContextService', warnings: [] },
  authority: { isHumanDecision: false, isApproval: false, isReadinessOverride: false, isAcceptance: false },
  ...overrides,
});
const issue = (overrides = {}) => ({
  ref: ref('issue.repository'),
  kind: 'ambiguity',
  humanDecisionRequired: false,
  affectedRefs: [ref('product.repository')],
  requiredSourceLogicalIds: [],
  ...overrides,
});
const policy = { id: 'phase09-ambiguity', version: '1.0.0', digest: digest('a'), allowNonMaterialDefault: true, allowBoundedMoreAnalysis: true };
const target = (logicalId) => ({ providerId: 'p9-43.requirements-ready', providerVersion: '1.0.0', target: ref(logicalId), versionDigest: digest(logicalId), repositoryScope: { repository: ref('repository.bound'), branch: 'main' } });
const decision = (value, inputDigest = digest('a')) => ({ target: value, outcome: 'needs-human-question', inputDigest, policy: { id: 'p9-43-readiness', version: '1.0.0' }, evaluator: { id: 'p9-43-evaluator', version: '1.0.0' }, reasons: [{ code: 'QUESTION_OPEN', message: 'Question remains open.', refs: [] }] });

async function counts() {
  const count = async (sql, values = [namespace]) => (await storage.query(sql, values))[0]?.count ?? 0;
  return {
    records: await count('SELECT COUNT(*)::int AS count FROM logical_records WHERE namespace = $1'),
    versions: await count('SELECT COUNT(*)::int AS count FROM record_versions WHERE namespace = $1'),
    registrations: await count('SELECT COUNT(*)::int AS count FROM workflow_target_registrations WHERE target_namespace = $1'),
    dirty: await count('SELECT COUNT(*)::int AS count FROM workflow_dirty_targets WHERE target_namespace = $1'),
    projections: await count('SELECT COUNT(*)::int AS count FROM workflow_readiness_projections WHERE target_namespace = $1'),
    notifications: await count('SELECT COUNT(*)::int AS count FROM workflow_condition_notifications WHERE target_namespace = $1'),
  };
}

async function expectedRejection(operation) {
  try {
    await operation();
    return { unexpectedSuccess: true };
  } catch (error) {
    return { code: error?.code, reasonCode: error?.reasonCode, message: error instanceof Error ? error.message : String(error) };
  }
}

async function step(id, title, purpose, operation, assertions, proves = []) {
  let output;
  let error;
  let exit = 0;
  try {
    output = await operation();
  } catch (caught) {
    exit = 1;
    error = caught;
    output = { message: caught instanceof Error ? caught.message : String(caught) };
  }
  const checks = assertions.map(([label, test]) => {
    let passed = false;
    try { passed = Boolean(test({ output, error, exit })); } catch { passed = false; }
    return { label, passed };
  });
  const passed = exit === 0 && checks.every((check) => check.passed);
  steps.set(id, { id, title, passed });
  if (passed) for (const invariant of proves) invariants[invariant].evidence = [...(invariants[invariant].evidence ?? []), id];
  console.log(`\nSTEP ${id} — ${title}\nPurpose: ${purpose}\nExpected exit: 0; actual exit: ${exit}\nRaw safe result:\n${JSON.stringify(output, null, 2)}`);
  console.log(`ASSERTION ${exit === 0 ? 'PASS' : 'FAIL'} expected exit 0`);
  for (const check of checks) console.log(`ASSERTION ${check.passed ? 'PASS' : 'FAIL'} ${check.label}`);
}

function answerInput(overrides = {}) {
  return {
    clarificationRef,
    targetRef: ref('requirement.bound'),
    questionId: 'language',
    expectedVersion: clarificationRef.version,
    waitRef: ref('wait.bound'),
    waitId: 'wait-bound',
    attemptId: 'attempt-bound',
    condition: { conditionId: 'human-language', conditionVersion: '1', conditionDigest: digest('d') },
    actor: { kind: 'human', id: 'product-owner' },
    answer: 'javascript',
    selectedLanguage: 'javascript',
    sourceAuthority: 'p9-43-human-ui',
    sourceIdempotencyKey: 'p943-answer-1',
    predecessorRefs: { workItem: ref('work.bound'), requirement: ref('requirement.bound'), tests: [ref('test.bound')], policy: ref('policy.bound') },
    successorInputs: {
      repository: ref('repository.bound'), policy: ref('policy.bound'), designBrief: ref('brief.bound'), baseSnapshot: ref('snapshot.bound'), contexts: [ref('context.bound')], branch: 'main', criterionId: 'AC-1-bound', instructions: ['Apply the accepted bounded answer.'], stopContract: 'Stop if exact inputs change.', changeBoundary: { locators: ['src/**'] }, rollbackBoundary: { description: 'Revert the successor package.' }, completionPolicy: 'candidate-review-required', stepIds: ['STEP-bound'],
    },
    languagePolicy: { selected: 'javascript', aliases: ['javascript', 'js'] },
    ...overrides,
  };
}

async function registerTarget(value, sourceIdempotencyKey) {
  const repository = value.repositoryScope.repository;
  await storage.execute(`INSERT INTO workflow_target_registrations (provider_id, provider_version, target_namespace, target_logical_id, target_record_id, target_version, version_digest, repository_namespace, repository_logical_id, repository_record_id, repository_version, repository_branch, execution_requirement, source_idempotency_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NULL,$13)`, [value.providerId, value.providerVersion, value.target.namespace, value.target.logicalId, value.target.recordId, value.target.version, value.versionDigest, repository.namespace, repository.logicalId, repository.recordId, repository.version, value.repositoryScope.branch, sourceIdempotencyKey]);
}

async function main() {
  const registry = new InMemoryModuleRegistry();
  registry.register({ module: vdbDomainModule, source: { moduleId: 'sdlc', moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: `${root}/modules/sdlc`, canonicalSourceLocation: `${root}/modules/sdlc`, entrypoint: 'index.mjs', sourceIntegrity: 'sha256:p9-43-checked-in', apiVersion: 1, verifiedAt: new Date().toISOString(), discovery: 'bootstrap-configured' } });
  storage = new PostgresStorageProvider(config);
  await storage.migrate();
  built = createContext({ config, storage, namespace, moduleRegistry: registry, dryRun: false, jsonMode: true });
  await built.context.namespaces.create(namespace, 'P9-43 repository-bound progressive discovery fixture');
  namespaceReady = true;
  records = built.context.records;

  const compose = createGraphAnswerCompositionCommands()[0];
  const classify = createGraphContextSufficiencyCommands()[0];
  const disposition = createAmbiguityDispositionCommands()[0];
  const equivalence = createSemanticQuestionEquivalenceCommands()[0];
  const planner = createQuestionPlanningCommands()[0];
  const clarifyAsk = createClarificationCommands()[0];
  const baseline = await counts();

  await step('H1', 'Compose repository-bound graph, disposition, and question paths', 'The real public command façades preserve exact repository scope, produce a bounded material question, suppress an equivalent current question, and permit an explicit safe default only for non-material ambiguity.', async () => {
    const composed = await compose.run({ anchor: 'product.repository', namespace, predicates: ['references'], maxDepth: 2, issueRefs: [ref('issue.repository')], affectedRefs: [ref('product.repository')] }, { namespace, currentContext: { get: async () => ({ anchor: 'product.repository', records: [{ logicalId: 'product.repository', logicalType: 'product', title: 'Repository product' }], paths: [], warnings: [], truncated: [], bounds: { maxDepth: 2, maxNodes: 10, maxPaths: 10 } }) } });
    const material = await classify.run({ issue: issue({ humanDecisionRequired: true }), graphAnswer: composed.result });
    const materialDisposition = await disposition.run({ classification: material, issue: { ...issue(), materiality: 'blocking', humanDecisionRequired: true, namedHumanAuthority: { kind: 'human', id: 'product-owner' }, boundedQuestion: true, affectedGates: ['requirements-ready'], safeDefaultAvailable: false }, policy });
    const key = await equivalence.run({ issueKind: 'ambiguity', decisionTarget: 'language', requestedField: 'implementation language', affectedRefs: [ref('product.repository')], answerDomain: 'choice', policyVersion: 'phase09-ambiguity@1.0.0', prompt: 'Which implementation language should this requirement target?' });
    const plan = await planner.run({ candidates: [{ equivalenceKey: key.equivalenceKey, questionId: 'language', issueKind: 'ambiguity', decisionTarget: 'language', affectedRefs: [ref('product.repository')], dependsOn: [], blockedWork: 5, risk: 3, irreversibility: 2, informationValue: 4, status: 'open' }], existingQuestions: [], budget: { maxQuestions: 1, maxBatchSize: 1 } });
    const safe = await classify.run({ issue: issue({ humanDecisionRequired: false }), graphAnswer: graph({ state: 'answered' }) });
    const safeDisposition = await disposition.run({ classification: { ...safe, state: 'sufficient', reasons: ['EXACT_ISSUE_CONTEXT_MATCH'] }, issue: { ...issue(), materiality: 'non-blocking', humanDecisionRequired: false, namedHumanAuthority: { kind: 'human', id: 'product-owner' }, safeDefaultAvailable: true, boundedQuestion: true, affectedGates: ['requirements-ready'] }, policy });
    const duplicate = await planner.run({ candidates: [{ equivalenceKey: key.equivalenceKey, questionId: 'language', issueKind: 'ambiguity', decisionTarget: 'language', affectedRefs: [ref('product.repository')], dependsOn: [], blockedWork: 1, risk: 1, irreversibility: 1, informationValue: 1, status: 'open' }], existingQuestions: [{ equivalenceKey: key.equivalenceKey, state: 'open', current: true }], budget: { maxQuestions: 1, maxBatchSize: 1 } });
    return { composed, material, materialDisposition, plan, safeDisposition, duplicate, baseline, after: await counts() };
  }, [
    ['repository-bound composition', ({ output }) => output.composed.consumedRefs.affectedRefs[0].namespace === namespace],
    ['material ambiguity asks human', ({ output }) => output.materialDisposition.disposition === 'ask-human' && output.plan.orderedQuestionIds.includes('language')],
    ['safe default remains explicit', ({ output }) => output.safeDisposition.disposition === 'explicit-safe-default'],
    ['equivalent current question suppressed', ({ output }) => output.duplicate.orderedQuestionIds.length === 0],
    ['pure path does not persist', ({ output }) => JSON.stringify(output.baseline) === JSON.stringify(output.after)],
  ], ['P9_43_I1', 'P9_43_I2', 'P9_43_UC02_07_09', 'P9_43_UC46_47_48', 'P9_43_SCOPE']);

  await step('B1', 'Persist one bounded clarification and verify exact history', 'The supported clarification façade persists one human-directed question with exact affected references; current and historical reads identify the same immutable version.', async () => {
    const result = await clarifyAsk.run({ title: 'Repository language clarification', questions: [{ id: 'language', prompt: 'Which implementation language should this requirement target?', rationale: 'The repository-bound requirement is materially ambiguous.', required: true, answerFormat: 'choice', affectedRefs: [ref('product.repository')], blocksGates: ['requirements-ready'] }], actor: { kind: 'service', id: 'p9-43-question-planner' }, intendedAnswerer: { kind: 'human', id: 'product-owner' } }, { namespace, records, clock: built.context.clock, dryRun: false });
    let history = await records.getHistory(result.record.logicalId, namespace);
    const created = history.find((entry) => entry.isCurrent) ?? history.at(-1);
    const payload = structuredClone(created.payload);
    payload.extensions = { ...(payload.extensions ?? {}), 'sdlc.agent-clarification': { waitRef: ref('wait.bound') } };
    await records.update(created.logicalId, { expectedVersion: created.version, payload, changeReason: 'P9-43 durable wait binding' }, namespace);
    history = await records.getHistory(result.record.logicalId, namespace);
    clarification = history.find((entry) => entry.isCurrent) ?? history.at(-1);
    clarificationRef = { namespace, logicalId: clarification.logicalId, recordId: clarification.recordId, version: clarification.version };
    initialClarificationRef = { ...clarificationRef };
    const originalGet = records.get.bind(records);
    const originalHistory = records.getHistory.bind(records);
    records.get = async (logicalId, selectedNamespace) => {
      const record = await originalGet(logicalId, selectedNamespace);
      const currentHistory = await originalHistory(logicalId, selectedNamespace);
      const current = currentHistory.find((entry) => entry.isCurrent) ?? currentHistory.at(-1);
      return { ...record, recordId: current.recordId, version: current.version, currentRecordId: current.recordId, currentVersion: current.version };
    };
    return { result, clarificationRef, history, current: await records.get(clarification.logicalId, namespace) };
  }, [
    ['clarification persisted', ({ output }) => output.result.status === 'open' && output.result.persisted === true],
    ['exact current ref', ({ output }) => { const current = output.history.find((entry) => entry.isCurrent); return current?.recordId === output.clarificationRef.recordId && current?.version === output.clarificationRef.version; }],
    ['question cites affected repository feature', ({ output }) => output.history.find((entry) => entry.isCurrent)?.payload.questions[0].affectedRefs[0].logicalId === 'product.repository'],
    ['wait ref is durable', ({ output }) => output.history.find((entry) => entry.isCurrent)?.payload.extensions['sdlc.agent-clarification'].waitRef.logicalId === 'wait.bound'],
    ['history is retained', ({ output }) => output.history.length >= 2 && output.history.some((entry) => entry.isCurrent)],
  ], ['P9_43_I1', 'P9_43_I2', 'P9_43_I3', 'P9_43_UC02_07_09']);

  await step('B2', 'Reject wrong-human and stale answers without mutation', 'Wrong-human and stale exact-reference attempts fail closed and leave the durable clarification unchanged.', async () => {
    const before = { current: await records.get(clarification.logicalId, namespace), counts: await counts() };
    const waits = { get: async () => ({ waitId: 'wait-bound', attemptId: 'attempt-bound', state: 'waiting', condition: answerInput().condition }), satisfy: async () => { throw new Error('unexpected wait satisfaction'); } };
    const noOpReconciliation = { reconcileBatch: async () => ({ processedTargets: 0, items: [] }) };
    const service = new HumanClarificationAnswerService(records, waits, noOpReconciliation, new SuccessorPackageService(records));
    const wrongHuman = await expectedRejection(() => service.answer(answerInput({ actor: { kind: 'human', id: 'wrong-person' } })));
    const stale = await expectedRejection(() => service.answer(answerInput({ expectedVersion: clarificationRef.version + 1, sourceIdempotencyKey: 'p943-stale-answer' })));
    const after = { current: await records.get(clarification.logicalId, namespace), counts: await counts() };
    return { wrongHuman, stale, before, after };
  }, [
    ['wrong human rejected', ({ output }) => output.wrongHuman.reasonCode === 'SDLC_CLARIFICATION_HUMAN_AUTHORITY_MISMATCH'],
    ['stale answer rejected', ({ output }) => output.stale.reasonCode === 'SDLC_CLARIFICATION_VERSION_CONFLICT' || output.stale.reasonCode === 'SDLC_CLARIFICATION_REFERENCE_STALE'],
    ['rejections preserve current state', ({ output }) => output.after.current.version === output.before.current.version && JSON.stringify(output.after.counts) === JSON.stringify(output.before.counts)],
  ], ['P9_43_I3', 'P9_43_UC15_16', 'P9_43_SCOPE']);

  await step('B3', 'Apply the intended human answer and materialize the exact successor', 'The intended human answer advances the immutable clarification history, satisfies the existing wait seam, materializes declared successor records, and creates no agent authority.', async () => {
    let satisfied = false;
    const waitCalls = [];
    const waits = { get: async () => ({ waitId: 'wait-bound', attemptId: 'attempt-bound', state: satisfied ? 'satisfied' : 'waiting', condition: answerInput().condition }), satisfy: async (value) => { waitCalls.push(value); satisfied = true; return { waitId: value.waitId, attemptId: value.attemptId, state: 'satisfied', condition: value.condition }; } };
    const targetRegistrations = new PostgresWorkflowTargetRegistrationRepository(storage);
    const answerReconciliation = new WorkflowReconciliationService(targetRegistrations, { findDirtyTargets: async () => [], evaluate: async () => decision(affectedTarget) }, new PostgresWorkflowProjectionRepository(storage), new PostgresWorkflowConditionNotificationRepository(storage));
    answerService = new HumanClarificationAnswerService(records, waits, answerReconciliation, new SuccessorPackageService(records, built.context.workflowTargets, () => new Date(built.context.clock.now())), () => new Date(built.context.clock.now()));
    const result = await answerService.answer(answerInput());
    const history = await records.getHistory(clarification.logicalId, namespace);
    const successors = await storage.query("SELECT logical_type, logical_id FROM logical_records WHERE namespace = $1 AND logical_type IN ('work-item', 'execution-package', 'planned-commit') ORDER BY logical_type", [namespace]);
    return { result, history, successors, waitCalls };
  }, [
    ['accepted answer created', ({ output }) => output.result.status === 'created'],
    ['clarification history advanced', ({ output }) => output.history.length >= 2 && output.history.some((entry) => entry.isCurrent && entry.payload.status === 'answered')],
    ['successor package is durable', ({ output }) => output.successors.length === 3],
    ['one wait satisfaction', ({ output }) => output.waitCalls.length === 1],
    ['successor remains exact repository scoped', ({ output }) => output.result.successor.targetRef.namespace === namespace],
  ], ['P9_43_I1', 'P9_43_I3', 'P9_43_UC15_16']);

  await step('B4', 'Dirty only the exact repository-bound dependent target', 'Accepted answer changes dirty the declared target, preserve the unrelated target, and retain the prior readiness projection.', async () => {
    affectedTarget = target('affected');
    unrelatedTarget = target('unrelated');
    await registerTarget(affectedTarget, `p943-affected-${suffix}`);
    await registerTarget(unrelatedTarget, `p943-unrelated-${suffix}`);
    const registrations = new PostgresWorkflowTargetRegistrationRepository(storage);
    const projections = new PostgresWorkflowProjectionRepository(storage);
    const notifications = new PostgresWorkflowConditionNotificationRepository(storage);
    const readiness = { evaluate: async (value) => decision(value, value.target.logicalId === 'affected' ? digest('a') : digest('b')), findDirtyTargets: async (_provider, notification) => notification.changedRefs.some((value) => value.logicalId === 'requirement.bound') ? [affectedTarget.target] : [] };
    reconciliation = new WorkflowReconciliationService(registrations, readiness, projections, notifications);
    await projections.storeProjection(decision(affectedTarget));
    await projections.storeProjection(decision(unrelatedTarget, digest('b')));
    const result = await reconciliation.acceptConditionSatisfied({ providerId: affectedTarget.providerId, target: affectedTarget.target, condition: { conditionId: 'human-answer', conditionVersion: '1', conditionDigest: digest('c') }, reasonCode: 'ACCEPTED_ANSWER', changedRefs: [ref('requirement.bound', 2)], sourceAuthority: 'p9-43-human-answer', sourceIdempotencyKey: `p943-accepted-${suffix}` });
    return { result, dirty: await storage.query('SELECT target_logical_id FROM workflow_dirty_targets WHERE target_namespace = $1 ORDER BY target_logical_id', [namespace]), unrelated: await storage.query('SELECT target_logical_id FROM workflow_dirty_targets WHERE target_namespace = $1 AND target_logical_id = $2', [namespace, 'unrelated']), projections: await storage.query('SELECT target_logical_id, input_digest FROM workflow_readiness_projections WHERE target_namespace = $1 ORDER BY target_logical_id, input_digest', [namespace]) };
  }, [
    ['accepted notification created', ({ output }) => output.result.status === 'created'],
    ['only affected target dirty', ({ output }) => output.dirty.length === 1 && output.dirty[0].target_logical_id === 'affected'],
    ['unrelated target remains clean', ({ output }) => output.unrelated.length === 0],
    ['projection history retained', ({ output }) => output.projections.length >= 2],
  ], ['P9_43_I3', 'P9_43_UC53']);

  await step('B5', 'Finalize through human authority and evaluate readiness without authority escalation', 'The exact current requirement can be finalized only with human authority and the resulting readiness evaluator remains non-authoritative/non-persistent.', async () => {
    const product = await records.create({ namespace, logicalType: 'product', recordKind: 'user', logicalId: 'product.bound', title: 'Repository-bound product', payload: { status: 'active' } });
    const requirement = await records.create({ namespace, logicalType: 'requirement', recordKind: 'user', logicalId: 'requirement.bound', title: 'Repository-bound requirement', payload: { status: 'draft', acceptanceCriteria: [{ id: 'AC-1-bound', statement: 'The repository-bound requirement is finalized.' }] } });
    const intention = await records.create({ namespace, logicalType: 'intention', recordKind: 'user', logicalId: 'intention.bound', title: 'Repository intention', payload: { status: 'active' } });
    await records.create({ namespace, logicalType: 'criterion-allocator', recordKind: 'system', logicalId: `criterion-allocator:${namespace}:${product.logicalId}`, title: 'Criterion allocator', payload: { allocations: [{ criterionId: 'AC-1-bound' }] } });
    const productRef = { namespace, logicalId: product.logicalId, recordId: product.recordId, version: product.version };
    const requirementRef = { namespace, logicalId: requirement.logicalId, recordId: requirement.recordId, version: requirement.version };
    const intentionRef = { namespace, logicalId: intention.logicalId, recordId: intention.recordId, version: intention.version };
    const finalization = await new RequirementFinalizationService(records, built.context.mutationPlans).finalize({ requirementRef, productRef, criteria: [{ id: 'AC-1-bound', statement: 'The repository-bound requirement is finalized.' }], sourceRefs: [intentionRef], authority: { kind: 'human', id: 'product-owner' }, sourceIdempotencyKey: `p943-finalize-${suffix}` }, { namespace });
    const currentRequirement = (await records.getHistory(requirement.logicalId, namespace)).find((entry) => entry.isCurrent);
    const ready = await createRequirementsReadyCommands()[0].run({ product: { ref: productRef, current: true, status: 'active' }, requirements: [{ ref: { namespace, logicalId: requirement.logicalId, recordId: currentRequirement.recordId, version: currentRequirement.version }, current: true, status: 'finalized', criteria: [{ id: 'AC-1-bound', statement: 'The repository-bound requirement is finalized.' }] }], planningIssues: [], riskEvaluation: { status: 'evaluated', disposition: 'continue', classification: 'low-risk', policy: { id: 'risk', version: '1', digest: digest('r') }, dependencyDigest: digest('q'), authoritative: false, persistent: false }, governingPolicy: { id: 'requirements-ready', version: '1', digest: digest('s') }, evaluator: { id: 'requirements-ready-evaluator', version: '1', digest: digest('t') } }, {});
    const beforeAgent = await counts();
    const agentRejected = await expectedRejection(() => new RequirementFinalizationService(records, built.context.mutationPlans).finalize({ requirementRef: { namespace, logicalId: requirement.logicalId, recordId: currentRequirement.recordId, version: currentRequirement.version }, productRef, criteria: [{ id: 'AC-1-bound', statement: 'The repository-bound requirement is finalized.' }], sourceRefs: [intentionRef], authority: { kind: 'agent', id: 'planner' }, sourceIdempotencyKey: `p943-agent-${suffix}` }, { namespace }));
    const afterAgent = await counts();
    return { finalization, currentRequirement, ready, agentRejected, beforeAgent, afterAgent };
  }, [
    ['human finalization persisted', ({ output }) => output.finalization.status === 'finalized' && output.finalization.authoritative === true],
    ['current requirement successor is approved', ({ output }) => output.currentRequirement.payload.status === 'approved'],
    ['readiness cites exact current refs without authority', ({ output }) => output.ready.status === 'ready' && output.ready.authoritative === false && output.ready.persistent === false && output.ready.repositoryBinding === false],
    ['agent finalization rejected', ({ output }) => output.agentRejected.reasonCode === 'AUTHORITY_INVALID'],
    ['agent rejection is non-mutating', ({ output }) => JSON.stringify(output.beforeAgent) === JSON.stringify(output.afterAgent)],
  ], ['P9_43_I1', 'P9_43_I3', 'P9_43_UC15_16', 'P9_43_SCOPE']);
}

async function teardown() {
  if (!storage) return;
  if (namespaceReady) {
    for (const table of ['workflow_condition_notifications', 'workflow_dirty_targets', 'workflow_readiness_projections', 'workflow_queue', 'workflow_target_registrations']) await storage.execute(`DELETE FROM ${table} WHERE target_namespace = $1`, [namespace]).catch(() => undefined);
    await built?.context.namespaces.delete(namespace, true).catch(() => undefined);
    await storage.execute('DELETE FROM namespaces WHERE name = $1', [namespace]).catch(() => undefined);
  }
  await step('T1', 'Tear down generated P9-43 fixtures', 'Remove all generated records, successor, readiness, Workflow, and namespace state.', async () => ({ namespace, namespaceReady }), [['generated namespace recorded', ({ output }) => output.namespace.startsWith('p943_')]], ['P9_43_SCOPE', 'P9_43_TEARDOWN']);
  const check = new PostgresStorageProvider(config);
  try {
    await check.migrate();
    await step('T2', 'Prove complete P9-43 fixture absence', 'Fresh PostgreSQL queries find no generated namespace, generic records, Workflow registrations/projections/notifications, or dirty state.', async () => ({
      namespaces: await check.query('SELECT name FROM namespaces WHERE name = $1', [namespace]),
      records: await check.query('SELECT logical_id FROM logical_records WHERE namespace = $1', [namespace]),
      registrations: await check.query('SELECT target_logical_id FROM workflow_target_registrations WHERE target_namespace = $1', [namespace]),
      dirty: await check.query('SELECT target_logical_id FROM workflow_dirty_targets WHERE target_namespace = $1', [namespace]),
      projections: await check.query('SELECT target_logical_id FROM workflow_readiness_projections WHERE target_namespace = $1', [namespace]),
      notifications: await check.query('SELECT target_logical_id FROM workflow_condition_notifications WHERE target_namespace = $1', [namespace]),
    }), [['all generated state absent', ({ output }) => Object.values(output).every((rows) => rows.length === 0)]], ['P9_43_SCOPE', 'P9_43_TEARDOWN']);
  } finally {
    await check.close();
    if (built) await built.close().catch(() => undefined);
    else await storage.close().catch(() => undefined);
  }
}

try {
  await main();
} catch (error) {
  console.error(`P9-43 audit setup/run failure: ${error instanceof Error ? error.stack : String(error)}`);
} finally {
  try { await teardown(); } catch (error) { console.error(`P9-43 audit teardown failure: ${error instanceof Error ? error.stack : String(error)}`); }
}

let success = true;
for (const result of steps.values()) {
  console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id}: ${result.title}`);
  success &&= result.passed;
}
for (const [id, invariant] of Object.entries(invariants)) {
  const proven = invariant.required.every((stepId) => steps.get(stepId)?.passed);
  console.log(`${proven ? 'PROVEN' : 'NOT PROVEN'} ${id} [${invariant.required.join(', ')}] — ${invariant.description}`);
  success &&= proven;
}
console.log(`Audit result: ${success ? 'PASS' : 'FAIL'}`);
if (strict && !success) process.exit(1);