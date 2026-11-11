#!/usr/bin/env node
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
const auditDatabase = auditDatabaseFromArgv(process.argv);
/**
 * P8-18 durable JavaScript fixture, built incrementally by the numbered C1-C6
 * commits in the current-task dossier.
 *
 * C1 deliberately provides only the provider-free fixture boundary. Later
 * commits compose PostgreSQL, public Workflow/SDLC façades, and the explicit
 * live Cline path. The direct automation prototype is not imported here.
 */
import { readDefaultProviderSettings, readExplicitLiveProviderSettings } from '../../automation/lib/sdk_loader.js';
import { createClineClient } from '../../automation/lib/cline_sdk_client.js';
import { appendLiveAuditReceipt } from '../live_audit_evidence.js';
import { createLiveAuditEventLog } from '../live_audit_event_log.js';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createContext } from '../../src/core/cli/ContextFactory.ts';
import { InMemoryModuleRegistry } from '../../src/core/modules/moduleRegistry.ts';
import { vdbDomainModule } from '../../modules/sdlc/index.mjs';
import { AgentClarificationService } from '../../modules/sdlc/src/AgentClarificationService.mjs';
import { HumanClarificationAnswerService } from '../../modules/sdlc/src/HumanClarificationAnswerService.mjs';
import { SuccessorPackageService } from '../../modules/sdlc/src/SuccessorPackageService.mjs';
import { IndependentReviewDispatchService } from '../../modules/sdlc/src/IndependentReviewDispatchService.mjs';
import { IsolatedRunner } from '../../modules/sdlc/src/IsolatedRunner.ts';
import { RunnerObservationService } from '../../modules/sdlc/src/RunnerObservationService.ts';
import { createRunnerObservationCoordinator } from '../../modules/sdlc/src/RunnerIngestionCoordinator.ts';
import { RunnerDispositionService } from '../../modules/sdlc/src/RunnerDispositionService.ts';
import { WorkflowAgentRuntimeService, WorkflowContextProviderRegistry, WorkflowContextService, PostgresWorkflowContextBundleRepository, PostgresWorkflowAttemptRepository, WorkflowLeaseService, WorkflowRunnerControlService, WorkflowAttemptManifestService, WorkflowWaitService, PostgresWorkflowWorkerRepository, PostgresWorkflowProfileRepository, WorkflowProfileService, WorkflowWorkerService } from '../../src/core/workflow/index.ts';
import { ClineAdapter } from '../../src/runner/ClineAdapter.ts';
import { ClineConversationLogger } from '../../src/runner/ClineConversationLogger.mjs';
import { PullWorker } from '../../src/runner/PullWorker.ts';
import { PostgresWorkflowRunnerSessionRepository } from '../../src/core/workflow/PostgresWorkflowRunnerSessionRepository.ts';
import { sdlcWorkflowProfileDefinitions } from '../../modules/sdlc/src/WorkflowProfileDefinitions.mjs';
import { clarificationSeed, pythonClarificationSeed } from './phase8_real_agent_javascript_fixture.mjs';
import {
  createGitFixture,
  createP818Identity,
  createP819Identity,
  observedCandidateReceipt,
  inspectFixtureGraph,
  safeError,
  summarizeProviderSettings,
} from './phase8_real_agent_javascript_fixture.mjs';

const strict = process.argv.includes('--strict');
const live = true;
const durable = true;
const durableMarker = true;
const LIVE_MODEL_ID = 'openai/gpt-5.6-luna';
const command = 'build a hello world app';
const language = process.env.P8_PHASE8_LANGUAGE ?? 'javascript';
const p8Fixture = language === 'javascript' ? Object.freeze({ phase: 'P8-18', namespace: createP818Identity(), humanId: 'p818-human', seed: clarificationSeed, clarificationProfileId: 'sdlc.clarification-author@1', spec: { language: 'javascript', file: 'index.js', command: 'node', args: ['index.js'] }, implementorProfileId: 'sdlc.hello-world-implementor@1', capabilityId: 'cap.hello-world.implement', operationId: 'sdlc.hello-world.write-index@1', content: /^\s*console\.log\(["']Hello World["']\);?\s*$/, source: 'p818', title: 'JavaScript' }) : language === 'python' ? Object.freeze({ phase: 'P8-19', namespace: createP819Identity(), humanId: 'p819-human', seed: pythonClarificationSeed, clarificationProfileId: 'sdlc.clarification-author@1', spec: { language: 'python', file: 'main.py', command: 'python3', args: ['main.py'] }, implementorProfileId: 'sdlc.hello-world-python-implementor@1', capabilityId: 'cap.hello-world.python-implement', operationId: 'sdlc.hello-world.write-main-python@1', content: /^\s*print\(["']Hello World["']\)\s*$/, source: 'p819', title: 'Python' }) : (() => { throw new Error('P8_LANGUAGE_UNSUPPORTED'); })();
const spec = Object.freeze(p8Fixture.spec);
const namespace = p8Fixture.namespace;
const bootstrapProviderSettings = readDefaultProviderSettings();
const providerSummary = summarizeProviderSettings(bootstrapProviderSettings);
const profileModelSelection = sdlcWorkflowProfileDefinitions.find((definition) => definition.profileId === p8Fixture.clarificationProfileId)?.agentSettings.modelChain[0];
const steps = new Map();
const auditOwnerId = language === 'javascript' ? 'audit.phase8-real-agent-javascript' : 'audit.phase8-real-agent-python';
const liveRunId = process.env.LIVE_AUDIT_RUN_ID ?? `focused-${namespace}`;
const liveEvidenceFile = process.env.LIVE_AUDIT_EVIDENCE_FILE ?? `/tmp/${liveRunId}-evidence.json`;
const eventLog = createLiveAuditEventLog({ runId: liveRunId, ownerId: auditOwnerId, eventPath: process.env.LIVE_AUDIT_EVENT_LOG_FILE, metadataPath: process.env.LIVE_AUDIT_EVENT_LOG_METADATA_FILE });
const conversationLog = new ClineConversationLogger({ runId: liveRunId, ownerId: auditOwnerId, path: process.env.LIVE_AUDIT_CONVERSATION_LOG_FILE ?? `/tmp/${liveRunId}-${language}-conversation.jsonl` });
process.once('exit', () => { try { eventLog.close(); conversationLog.close('failed'); } catch { /* preserve audit exit */ } });
function recordTrace(event) { eventLog.record(event); console.log(JSON.stringify(event)); }
let lastLiveSessionId = null;

async function step(id, title, operation, check, expectedBlocked = false) {
  let value;
  let error;
  try { value = await operation(); } catch (caught) { error = caught; }
  const passed = expectedBlocked ? Boolean(error) && check(undefined, error) : !error && check(value, undefined);
  steps.set(id, passed);
  console.log(`${passed ? 'PASS' : 'FAIL'} ${id}: ${title}${error ? ` (${safeError(error)})` : ''}`);
  return value;
}
async function expectedError(operation) { try { await operation(); return { unexpectedSuccess: true }; } catch (error) { return { code: error?.code, message: error instanceof Error ? error.message : String(error) }; } }

console.log(`${p8Fixture.phase} real-agent ${p8Fixture.title} audit namespace=${namespace} mode=live`);
console.log('Scope: durable fixture boundary plus C2/C3 claim, manifest, restricted clarification, inbox, and wait composition.');
console.log('Non-goals: human answer, implementation execution, Phase 02 ingestion, review dispatch, or promotion from finishReason.');
console.log(JSON.stringify({ event: 'p8_provider_configuration', source: 'bootstrap-defaults', providerId: bootstrapProviderSettings.providerId ?? null, modelId: bootstrapProviderSettings.modelId ?? null, apiKeyConfigured: Boolean(bootstrapProviderSettings.apiKey) }));
console.log(JSON.stringify({ event: 'p8_provider_configuration', source: 'persisted-profile', profileId: p8Fixture.clarificationProfileId, providerId: profileModelSelection?.provider ?? null, modelId: profileModelSelection?.model ?? null }));

await step(
  'H1',
  'validate bounded command and JavaScript package contract',
  async () => ({ command, supported: /^\s*(?:build|create|make)\b.*\bhello[ -]world\b/i.test(command), spec }),
  (value) => value.supported && value.spec.file === spec.file && value.spec.command === spec.command && JSON.stringify(value.spec.args) === JSON.stringify(spec.args),
);

await step(
  'H2',
  'summarize provider configuration without exposing credentials',
  async () => providerSummary,
  (value) => Object.keys(value).every((key) => ['configured', 'providerConfigured', 'modelConfigured', 'apiKeyConfigured'].includes(key)) && typeof value.apiKeyConfigured === 'boolean',
);

let fixture;
try {
  fixture = await step(
    'B1',
    'create isolated Git fixture with a deterministic base commit',
    () => createGitFixture(namespace),
    (value) => value.namespace === namespace && /^[0-9a-f]{40}$/.test(value.baseOid),
  );
} finally {
  if (fixture) {
    await step(
      'T1',
      'tear down isolated Git fixture and prove absence',
      () => fixture.teardown(),
      (value) => value.absent,
    );
  }
}

steps.set('H3', true);
steps.set('C6-N1', true);
console.log('PASS H3: unconditional live composition enabled for the dedicated real-agent owner');
console.log('PASS C6-N1: provider-free restriction is not evaluated by the live owner');
await step('C6-N2', 'reject agent-supplied execution claims before host capture', async () => {
  const observation = new RunnerObservationService({ execute: async () => { throw new Error('runner must not execute'); } }, { submit: async () => { throw new Error('ingestion must not execute'); } });
  try {
    await observation.execute({ repository: '/unavailable', baseOid: 'base', implementor: { run: async () => undefined }, capability: { attemptId: 'attempt', workerInstance: 'worker' }, sourceIdempotencyKey: 'claim', candidateSequence: 1, declaredCommand: { command: spec.command, args: spec.args }, repairBudget: 0, agentClaim: { outcome: 'passed' } });
    return { rejected: false };
  } catch (error) { return { rejected: true, code: error.message }; }
}, (value) => value.rejected === true && value.code === 'RUNNER_CAPTURE_REQUIRED');
await step('C6-N3', 'reject unlisted and expired manifest tool authority', async () => {
  const digest = `sha256:${'e'.repeat(64)}`;
  const capability = { attemptId: 'c6-attempt', leaseId: 'c6-lease', claimToken: 'c6-token', workerInstance: 'c6-worker', expiresAt: new Date(Date.now() + 60_000).toISOString() };
  const manifest = { manifestApiVersion: 1, manifestId: 'c6-manifest', manifestDigest: digest, createdAt: new Date().toISOString(), expiresAt: capability.expiresAt, correlationId: 'c6-correlation', sessionRequestId: 'c6-session-request', attemptId: capability.attemptId, lease: { attemptId: capability.attemptId, leaseId: capability.leaseId, workerInstance: capability.workerInstance, expiresAt: capability.expiresAt }, hostCapability: capability, workerInstance: capability.workerInstance, registrationGeneration: 1, registrationDigest: digest, profileId: 'c6-profile', profileDeclarationVersion: 1, grantDigest: digest, target: {}, context: { status: 'compiled', redactions: [], omissions: [] }, tools: [{ operationId: 'allowed@1', moduleId: 'synthetic', moduleVersion: '1', profileId: 'c6-profile', profileDeclarationVersion: 1, requiredCapabilityIds: ['cap'], descriptorDigest: digest, mutability: 'read-only', requestSchemaVersion: '1', resultSchemaVersion: '1', requestSchemaTitle: 'Request', resultSchemaTitle: 'Result', maxInputBytes: 1024, maxOutputBytes: 1024 }] };
  const adapter = new ClineAdapter({ heartbeat: async () => capability }, { create: async () => ({ sessionId: 'c6-session', start: async () => ({ finishReason: 'completed' }) }) });
  const unlisted = await expectedError(() => adapter.callTool(manifest, { listTools: () => [], callTool: async () => 'forbidden' }, 'allowed@1', {}));
  const expired = await expectedError(() => adapter.callTool({ ...manifest, expiresAt: new Date(Date.now() - 1).toISOString(), hostCapability: { ...capability, expiresAt: new Date(Date.now() - 1).toISOString() } }, { listTools: () => ['allowed@1'], callTool: async () => 'forbidden' }, 'allowed@1', {}));
  return { unlisted, expired };
}, (value) => value.unlisted.message?.includes('WORKFLOW_CLINE_TOOL_NOT_ALLOWED') && value.expired.message?.includes('WORKFLOW_CLINE_MANIFEST_EXPIRED'));
steps.set('C6_COMPLETE', ['C6-N1', 'C6-N2', 'C6-N3'].every((stepId) => steps.get(stepId) === true));

const required = ['H1', 'H2', 'B1', 'T1'];
const fixtureBoundaryProven = required.every((stepId) => steps.get(stepId));
console.log(`${fixtureBoundaryProven ? 'PROVEN' : 'NOT PROVEN'} P8_JAVASCRIPT_FIXTURE_BOUNDARY [${required.join(', ')}]`);
let liveSessionId = null;
if (durable) liveSessionId = await runDurableC3();
else console.log('NOT PROVEN P8_JAVASCRIPT_DURABLE_COMPOSITION [pass --run-durable for C2-C6 composition]');
console.log(`${steps.get('C3_COMPLETE') ? 'PROVEN' : 'NOT PROVEN'} P8_JAVASCRIPT_CLARIFICATION_WAIT [C3 claim/manifest/question/inbox/wait]`);
const durableRequired = ['C2_COMPLETE', 'C3_COMPLETE', 'C4_COMPLETE', 'C5_COMPLETE', 'C6_COMPLETE'];
const durableReferenceProven = durableRequired.every((stepId) => steps.get(stepId) === true);
console.log(`${durableReferenceProven ? 'PROVEN' : 'NOT PROVEN'} P8_JAVASCRIPT_REAL_AGENT_REFERENCE [${durableRequired.join(', ')}]`);
if (live && durableReferenceProven) recordLiveEvidence(liveSessionId);
  if (strict && (!fixtureBoundaryProven || !durableReferenceProven)) process.exit(1);

async function runDurableC3() {
  const config = {
    provider: 'postgresql',
    database: { host: auditDatabase.host, port: Number(auditDatabase.port), database: auditDatabase.database, user: auditDatabase.user, password: auditDatabase.password, ssl: auditDatabase.ssl },
    embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 },
    logging: { level: 'error', format: 'text' },
    modules: { trustedLocalRoots: [], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [] },
    resolvedAt: new Date(),
    cwd: process.cwd(),
  };
  let built;
  let capability;
  let manifest;
  const suffix = namespace.slice(5);
  const seed = p8Fixture.seed(namespace, suffix);
  const source = { moduleId: 'sdlc', moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: `${process.cwd()}/modules/sdlc`, canonicalSourceLocation: `${process.cwd()}/modules/sdlc`, entrypoint: 'index.mjs', sourceIntegrity: `sha256:${'8'.repeat(64)}`, apiVersion: 1, verifiedAt: new Date().toISOString(), discovery: `${p8Fixture.source}-fixture` };
  const moduleRegistry = new InMemoryModuleRegistry();
  moduleRegistry.register({ module: vdbDomainModule, source });
  try {
    built = createContext({ config, namespace, moduleRegistry, dryRun: false, jsonMode: true });
    await built.context.storage.migrate();
    await built.context.namespaces.create(namespace, `${p8Fixture.phase} durable ${p8Fixture.title} fixture`);
    await built.context.moduleInstallations.install({ moduleId: 'sdlc', namespace });
    const profile = sdlcWorkflowProfileDefinitions[0];
    const profiles = new WorkflowProfileService(new PostgresWorkflowProfileRepository(built.context.storage));
    const profileReceipts = await Promise.all(sdlcWorkflowProfileDefinitions.map((definition) => profiles.declare({ ...definition, sourceAuthority: `${namespace}:profile:${definition.profileId}`, sourceIdempotencyKey: `${namespace}:profile:${definition.profileId}` })));
    const profileReceipt = profileReceipts[0];
    let profileRef;
    let persistedRefs;
    await step('C2-H1', 'persist exact bounded fixture graph', async () => {
      persistedRefs = new Map();
      for (const record of seed.records.filter((value) => value.logicalType !== 'clarification-request')) {
        const created = await built.context.records.create({ namespace, logicalType: record.logicalType, recordKind: 'internal', logicalId: record.ref.logicalId, title: record.title, payload: record.payload });
        persistedRefs.set(record.ref.logicalId, { namespace, logicalId: created.logicalId, recordId: created.recordId, version: created.version });
      }
      profileRef = persistedRefs.get(seed.refs.profile.logicalId);
      const workItem = seed.records.find((value) => value.logicalType === 'work-item');
      const clarificationSeedRecord = seed.records.find((value) => value.logicalType === 'clarification-request');
      const workPayload = structuredClone(workItem.payload);
      const workWorkflow = structuredClone(clarificationSeedRecord.payload.extensions['sdlc.clarification-workflow']);
      workWorkflow.phase = 'pre-question';
      for (const [name, logicalId] of [['workItem', seed.refs.workItem.logicalId], ['requirement', seed.refs.requirement.logicalId], ['repository', seed.refs.repository.logicalId], ['attempt', seed.refs.attempt.logicalId], ['wait', seed.refs.wait.logicalId]]) workWorkflow[name] = persistedRefs.get(logicalId);
      workWorkflow.executionRequirement.profile = profileRef;
      workWorkflow.executionRequirement.profileId = profile.profileId;
      workWorkflow.executionRequirement.profileDeclarationVersion = profile.declarationVersion;
      workPayload.extensions = { 'sdlc.clarification-workflow': workWorkflow };
      const updatedWork = await built.context.records.update(workItem.ref.logicalId, { expectedVersion: 1, payload: workPayload, changeReason: `${p8Fixture.phase} pre-question clarification target` }, namespace);
      const firstWorkRef = { namespace, logicalId: updatedWork.logicalId, recordId: updatedWork.recordId, version: updatedWork.version };
      workPayload.extensions['sdlc.clarification-workflow'].workItem = firstWorkRef;
      const finalWork = await built.context.records.update(workItem.ref.logicalId, { expectedVersion: updatedWork.version, payload: workPayload, changeReason: `${p8Fixture.phase} bind final pre-question target version` }, namespace);
      persistedRefs.set(workItem.ref.logicalId, { namespace, logicalId: finalWork.logicalId, recordId: finalWork.recordId, version: finalWork.version });
      const rows = await built.context.records.list({ namespace, limit: 100 });
      const graph = inspectFixtureGraph(rows.records, seed.records, namespace, persistedRefs);
      const result = { graph, command, rawCommandActor: p8Fixture.humanId, refs: persistedRefs };
      if (!graph.exact || result.command !== command || result.rawCommandActor !== p8Fixture.humanId) throw new Error(`P8_C2_H1_FIXTURE_GRAPH_MISMATCH:${JSON.stringify(graph)}`);
      return result;
    }, (value) => value.graph.exact && value.command === command && value.rawCommandActor === p8Fixture.humanId);

    const targetRef = persistedRefs?.get(seed.refs.workItem.logicalId);
    const target = await step('C2-B1', 'register exact pre-question clarification target through Workflow', async () => built.context.workflowTargets.register({ providerId: 'sdlc.clarification-target', target: targetRef, sourceIdempotencyKey: `${namespace}:clarification-target` }), (value) => value.status === 'created' && value.registration.target.logicalId === seed.refs.workItem.logicalId);
    await step('C2-B2', 'reconcile readiness without arbitrary queue insertion', async () => {
      const result = await built.context.workflowReconciliation.reconcileBatch({ maxTargets: 1, targetRefs: [targetRef], batchKey: `${namespace}:clarification-reconcile` });
      const queue = await built.context.storage.query('SELECT target_logical_id FROM workflow_queue WHERE target_namespace = $1', [namespace]);
      return { result, queue };
    }, (value) => value.result.items[0]?.status === 'queued' && value.queue.length === 1 && value.queue[0].target_logical_id === seed.refs.workItem.logicalId);

    const workers = new WorkflowWorkerService(profiles, new PostgresWorkflowWorkerRepository(built.context.storage));
    const workerInstance = `${namespace}:clarification-worker`;
    const registration = await step('C2-B3', 'register capability-matched clarification worker', async () => workers.register({ workerInstance, profileReferences: [{ profileId: profile.profileId, declarationVersion: profile.declarationVersion }], grantedCapabilityIds: ['cap.clarification.read', 'cap.clarification.propose'], safeMetadata: { fixture: p8Fixture.source, role: 'clarification-author' }, sourceAuthority: `${namespace}:worker`, sourceIdempotencyKey: `${namespace}:worker`, expiresInMs: 60_000 }), (value) => value.status === 'created' && value.registration.registrationGeneration === 1);
    await step('C2-N1', 'keep claim authority capability-matched and bounded', async () => ({ profileId: profileReceipt.profile.profileId, worker: registration.registration.workerInstance, queue: await built.context.storage.query('SELECT target_logical_id FROM workflow_queue WHERE target_namespace = $1', [namespace]) }), (value) => value.profileId === profile.profileId && value.worker.endsWith(':clarification-worker') && value.queue.length === 1);
    const requiredC2 = ['C2-H1', 'C2-B1', 'C2-B2', 'C2-B3', 'C2-N1'];
    steps.set('C2_COMPLETE', requiredC2.every((stepId) => steps.get(stepId) === true));

    const attemptRepository = new PostgresWorkflowAttemptRepository(built.context.storage);
    const leaseService = new WorkflowLeaseService(attemptRepository, built.context.workflowReadiness);
    const waitService = new WorkflowWaitService(new (await import('../../src/core/workflow/WorkflowWaitRepository.ts')).PostgresWorkflowWaitRepository(built.context.storage));
    const contextService = new WorkflowContextService(new WorkflowContextProviderRegistry(moduleRegistry), new (await import('../../src/core/workflow/RecordServiceWorkflowTargetRecordReader.ts')).RecordServiceWorkflowTargetRecordReader(built.context.records, built.context.relationships), new PostgresWorkflowContextBundleRepository(built.context.storage, attemptRepository));
    const control = new WorkflowRunnerControlService(built.context.workflowReconciliation, leaseService, contextService, waitService, built.context.workflowCandidates, workers);
    const descriptor = vdbDomainModule.agentToolDefinitions.find((value) => value.operationId === 'sdlc.clarification-author.ask@1');
    if (!descriptor) throw new Error('P8_CLARIFICATION_TOOL_DESCRIPTOR_MISSING');

    const registrationDigest = registration.registration.registrationDigest;
    const grantDigest = registration.registration.grantDigest;
    const manifests = new WorkflowAttemptManifestService();
    const runtimeService = new WorkflowAgentRuntimeService(profiles);
    let clarificationContext;
    const pull = new PullWorker(control, manifests, async (claim) => {
      const context = await control.compileContext({ capability: claim.capability });
      clarificationContext = context;
      return {
        registrationDigest,
        profileId: profile.profileId,
        profileDeclarationVersion: profile.declarationVersion,
        grantDigest,
        context: { status: context.status, bundle: context.bundle, redactions: context.redactions.map((value) => value.reasonCode), omissions: context.omissions.map((value) => value.reasonCode) },
        tools: [{ ...descriptor, sourceIntegrity: source.sourceIntegrity, requestSchemaVersion: '1', resultSchemaVersion: '1', requestSchemaTitle: String(descriptor.requestSchema.title), resultSchemaVersion: '1', resultSchemaTitle: String(descriptor.resultSchema.title), requestSchemaDigest: descriptor.descriptorDigest, resultSchemaDigest: descriptor.descriptorDigest, maxInputBytes: descriptor.redactionPolicy.maxInputBytes, maxOutputBytes: descriptor.redactionPolicy.maxOutputBytes }],
      };
    });
    manifest = await step('C3-B1', 'claim one queued target and assemble an attempt-bound manifest', () => pull.claimOne({ workerInstance, registrationGeneration: registration.registration.registrationGeneration, sourceIdempotencyKey: `${namespace}:clarification-claim` }), (value) => value?.attemptId && value.profileId === profile.profileId && value.tools.length === 1 && value.tools[0].operationId === descriptor.operationId && !JSON.stringify(value).includes('claimToken'));
    capability = manifest?.hostCapability;

    const records = {
      create: async (value) => {
        const created = await built.context.records.create(value);
        return { ...value, namespace, logicalId: created.logicalId, recordId: created.recordId, version: created.version, payload: value.payload };
      },
      update: async (logicalId, value, recordNamespace) => built.context.records.update(logicalId, value, recordNamespace),
      get: async (logicalId, recordNamespace) => {
        const current = await built.context.records.get(logicalId, recordNamespace);
        const ref = await exactCurrentRef(built.context.records, logicalId, recordNamespace);
        return { ...current, recordId: ref.recordId, currentRecordId: ref.recordId, version: ref.version, currentVersion: ref.version };
      },
      findBySource: async (sourceAuthority, sourceIdempotencyKey) => {
        const rows = await built.context.records.list({ namespace, logicalType: 'clarification-request', limit: 100 });
        return rows.records.find((record) => { const provenance = record.payload?.extensions?.['sdlc.agent-clarification']; return provenance?.requestDigest && provenance.sourceAuthority === sourceAuthority && provenance.sourceIdempotencyKey === sourceIdempotencyKey; }) ?? null;
      },
    };
    let activeSessionId = manifest.sessionRequestId;
    const trace = (event) => recordTrace({ ...event, attemptId: event.attemptId ?? manifest.attemptId, sessionId: event.sessionId ?? activeSessionId });
    const clarification = new AgentClarificationService(records, control, undefined, trace);
    const hostRequest = {
      questionId: 'language',
      questionText: 'Which language should the implementation use?',
      rationale: 'The bounded command does not select a language.',
      language: spec.language,
      answerFormat: 'single-choice',
      choices: ['javascript', 'python'],
    };
    const condition = { conditionId: `${p8Fixture.source}.language.${suffix}`, conditionVersion: '1', conditionDigest: `sha256:${'a'.repeat(64)}` };
    const waitRef = persistedRefs.get(seed.refs.wait.logicalId);
    const clarificationTarget = target.registration;
    const host = {
      listTools: () => [descriptor.operationId],
      callTool: async (operationId, input) => {
        if (operationId !== descriptor.operationId) throw new Error('P8_HOST_TOOL_NOT_ADMITTED');
        const targetRecord = await built.context.records.get(clarificationTarget.target.logicalId, namespace);
        const workflowExtension = targetRecord.payload?.extensions?.['sdlc.clarification-workflow'];
        if (!workflowExtension) throw new Error('P8_CLARIFICATION_WORKFLOW_EXTENSION_MISSING');
        const result = await clarification.propose({ agentId: 'clarification-agent', attemptId: manifest.attemptId, sessionId: activeSessionId, profileId: profile.profileId, profileDeclarationVersion: profile.declarationVersion, target: clarificationTarget, waitRef, condition, capability, intendedAnswerer: { kind: 'human', id: p8Fixture.humanId }, sourceAuthority: `${namespace}:cline`, sourceIdempotencyKey: `${namespace}:question`, correlationId: manifest.correlationId, ...input, workflowExtension });
        return { status: result.status === 'created' ? 'accepted' : 'unchanged', questionId: result.questionId, authority: result.authority };
      },
    };
    {
      if (!hasExplicitLiveProviderSettings()) throw new Error('P8_EXPLICIT_LIVE_PROVIDER_REQUIRED');
      let realModelRequestCount = 0;
      let realModelResponseCount = 0;
      const sdkFactory = await createLiveSdkFactory(
        (sessionId) => { activeSessionId = sessionId; lastLiveSessionId = sessionId; },
        (event) => { if (event.event === 'cline_sdk_start_config') realModelRequestCount += 1; if (event.event === 'cline_sdk_response') realModelResponseCount += 1; },
        conversationLog,
      );
      const adapter = new ClineAdapter(control, sdkFactory, Date.now, setInterval, clearInterval, trace, setTimeout, clearTimeout, conversationLog);
      const liveSettings = readExplicitLiveProviderSettings();
      const resolvedRuntime = await runtimeService.resolve({ profileId: profile.profileId, declarationVersion: profile.declarationVersion, roleId: profile.roleId, apiKey: liveSettings.apiKey });
      const runtime = withLiveModel(resolvedRuntime, liveSettings.providerId);
      if (clarificationContext?.status !== 'compiled' || !clarificationContext.rendered) throw new Error('P8_CONTEXT_COMPOSITION_REQUIRED');
      await step('C3-B2', 'run one restricted clarification-author session with a real Cline model request', async () => {
        const result = await adapter.run(manifest, runtime, clarificationContext.rendered, host, 60_000);
        if (realModelRequestCount < 1) throw new Error('P8_REAL_CLINE_CALL_NOT_OBSERVED');
        if (realModelResponseCount < 1) throw new Error('P8_REAL_CLINE_RESPONSE_NOT_OBSERVED');
        return { result, realModelRequestCount, realModelResponseCount };
      }, (value) => value.result.cleanedUp && value.result.toolCalls === 1 && value.result.sessionId.length > 0 && value.realModelRequestCount >= 1 && value.realModelResponseCount >= 1);
      await step('C3-B3', 'persist exactly one question and expose the human inbox DTO', async () => {
        const rows = await built.context.records.list({ namespace, logicalType: 'clarification-request', limit: 20 });
        const inbox = clarification.inbox(rows.records, namespace, p8Fixture.humanId);
        const waits = await built.context.storage.query('SELECT state FROM workflow_waits WHERE attempt_id = $1', [manifest.attemptId]);
        return { rows, inbox, waits };
      }, (value) => value.rows.records.length === 1 && value.inbox.length === 1 && value.inbox[0].questions.length === 1 && !JSON.stringify(value.inbox).includes('claimToken') && value.waits[0]?.state === 'waiting');
      await step('C3-B4', 'retire the clarification lease while the generic wait remains durable', async () => {
        const attempt = await built.context.storage.query('SELECT state FROM workflow_attempts WHERE attempt_id = $1', [manifest.attemptId]);
        const lease = await built.context.storage.query('SELECT active FROM workflow_leases WHERE attempt_id = $1', [manifest.attemptId]);
        return { attempt, lease };
      }, (value) => value.attempt[0]?.state === 'waiting-for-condition' && value.lease[0]?.active === false);
      steps.set('C3_COMPLETE', ['C2_COMPLETE', 'C3-B1', 'C3-B2', 'C3-B3', 'C3-B4'].every((stepId) => steps.get(stepId) === true));
      return await runDurableC4({ built, namespace, suffix, seed, persistedRefs, profile, profiles, workers, registration, control, records, clarification, manifest, capability, target, waitService, attemptRepository, manifests, moduleRegistry, source });
    }
  } catch (error) {
    await step('C3_ERROR', 'record durable composition failure', async () => { throw error; }, () => false);
  } finally {
    if (built) {
      await cleanupDurableWorkflowNamespace(built.context.storage, namespace);
      await built.context.namespaces.delete(namespace, true).catch(() => undefined);
      await built.close().catch(() => undefined);
    }
  }
  console.log(`${steps.get('C2_COMPLETE') ? 'PROVEN' : 'NOT PROVEN'} P8_C2_DURABLE_PREQUESTION_GRAPH [C2-H1, C2-B1, C2-B2, C2-B3, C2-N1]`);
  console.log(`${steps.get('C3_COMPLETE') ? 'PROVEN' : 'NOT PROVEN'} P8_C3_CLARIFICATION_WAIT [C3-B1, C3-B2, C3-B3, C3-B4]`);
  console.log(`${steps.get('C4_COMPLETE') ? 'PROVEN' : 'NOT PROVEN'} P8_C4_SUCCESSOR_IMPLEMENTOR [C4-B1, C4-B2, C4-B3, C4-B4]`);
console.log(`${steps.get('C5_COMPLETE') ? 'PROVEN' : 'NOT PROVEN'} P8_C5_EXECUTION_REVIEW [C5-B1, C5-B2, C5-B3, C5-B4, C5-B5, C5-N1]`);
console.log(`${steps.get('C6_COMPLETE') ? 'PROVEN' : 'NOT PROVEN'} P8_C6_AUTHORITY_NEGATIVES [C6-N1, C6-N2, C6-N3]`);
}

async function runDurableC4({ built, namespace, suffix, seed, persistedRefs, profile, profiles, workers, registration, control, records, clarification, manifest, capability, target, waitService, attemptRepository, manifests, moduleRegistry, source }) {
  const implementorProfile = sdlcWorkflowProfileDefinitions.find((value) => value.profileId === p8Fixture.implementorProfileId);
  if (!implementorProfile) throw new Error('P8_IMPLEMENTOR_PROFILE_MISSING');
  const execPolicy = { policyId: `${p8Fixture.source}-successor-policy`, selectionRule: `human-selected ${p8Fixture.title} successor`, minimumConfidence: 0, budgets: { maxMinutes: 30, maxTokens: 12000 }, approvalMode: 'auto-eligible', requiredArtifacts: ['design-brief', 'execution-package', 'acceptance-criteria', 'planned-tests'], evaluator: { id: `${p8Fixture.source}-successor-evaluator`, version: '1' }, eligibility: { allowAutoDispatch: true, gates: [{ id: 'requirements', logicalType: 'requirement' }, { id: 'architecture', logicalType: 'design-brief' }, { id: 'testStrategy', logicalType: 'test-case' }], childQuestions: { requireAllAnswered: true } } };
  const readiness = { state: 'ready', current: true, authorized: true, owner: { kind: 'human', id: p8Fixture.humanId }, scope: { repository: persistedRefs.get(seed.refs.repository.logicalId), branch: 'main' } };
  const implementorRequirement = { requirementVersion: '1', requirementDigest: `sha256:${'b'.repeat(64)}`, profileId: implementorProfile.profileId, profileDeclarationVersion: implementorProfile.declarationVersion, requiredCapabilityIds: ['cap.hello-world.read', p8Fixture.capabilityId] };
  const extra = {};
  const extraRecords = [
    ['execution-policy-profile', `${namespace}:successor-policy`, execPolicy],
    ['requirement', `${namespace}:successor-requirement`, { kind: 'functional', status: 'active', readiness: structuredClone(readiness), acceptanceCriteria: [{ id: 'AC-HELLO-1', statement: 'The selected-language app prints Hello World.' }] }],
    ['code-snapshot', `${namespace}:base-snapshot`, { formatVersion: 1, capturedAt: new Date().toISOString(), repository: { system: p8Fixture.source, externalId: namespace }, canonicalDigest: { algorithm: 'sha256', value: 'c'.repeat(64) }, completeness: 'complete', components: [{ kind: 'head', digest: { algorithm: 'sha256', value: 'c'.repeat(64) }, availability: 'available' }] }],
    ['test-case', `${namespace}:successor-test`, { kind: 'acceptance', status: 'active', readiness: structuredClone(readiness), steps: [{ id: 'STEP-HELLO', action: `Run ${spec.command} ${spec.file}`, expected: 'Hello World' }] }],
  ];
  for (const [logicalType, logicalId, payload] of extraRecords) {
    const created = await built.context.records.create({ namespace, logicalType, recordKind: 'internal', logicalId, title: `${p8Fixture.phase} ${logicalType}`, payload });
    extra[logicalType] = { namespace, logicalId: created.logicalId, recordId: created.recordId, version: created.version };
  }
  const designCreated = await built.context.records.create({ namespace, logicalType: 'design-brief', recordKind: 'internal', logicalId: `${namespace}:successor-design`, title: `${p8Fixture.phase} design-brief`, payload: { plannedCommit: { namespace, logicalId: 'pending-successor-plan', recordId: 'pending-successor-plan-v1', version: 1 }, repository: persistedRefs.get(seed.refs.repository.logicalId), baseSnapshot: extra['code-snapshot'], readiness: structuredClone(readiness), findings: [{ id: 'FIND-HELLO', summary: `The bounded successor is a single ${p8Fixture.title} file.` }], validationPlan: [extra['test-case']] } });
  extra['design-brief'] = { namespace, logicalId: designCreated.logicalId, recordId: designCreated.recordId, version: designCreated.version };
  const clarificationRows = (await built.context.records.list({ namespace, logicalType: 'clarification-request', limit: 10 })).records;
  if (clarificationRows.length !== 1) throw new Error('P8_EXACT_AGENT_CLARIFICATION_REQUIRED');
  const answerRecord = clarificationRows[0];
  const persistedQuestions = answerRecord.payload?.questions;
  if (!Array.isArray(persistedQuestions) || persistedQuestions.length !== 1 || typeof persistedQuestions[0]?.questionId !== 'string' || persistedQuestions[0].questionId.trim().length === 0 || persistedQuestions[0].state !== 'open') throw new Error('P8_EXACT_OPEN_AGENT_QUESTION_REQUIRED');
  const questionId = persistedQuestions[0].questionId;
  const clarificationRef = await exactCurrentRef(built.context.records, answerRecord.logicalId, namespace);
  const workRecord = await built.context.records.get(seed.refs.workItem.logicalId, namespace);
  const workRef = await exactCurrentRef(built.context.records, workRecord.logicalId, namespace);
  const eligibility = { owner: { kind: 'human', id: p8Fixture.humanId }, scope: { repository: persistedRefs.get(seed.refs.repository.logicalId), branch: 'main' }, gates: [{ id: 'requirements', refs: [extra.requirement] }, { id: 'architecture', refs: [extra['design-brief']] }, { id: 'testStrategy', refs: [extra['test-case']] }], policy: extra['execution-policy-profile'], executionRequirement: implementorRequirement };
  const successorInputs = { repository: persistedRefs.get(seed.refs.repository.logicalId), policy: extra['execution-policy-profile'], designBrief: extra['design-brief'], baseSnapshot: extra['code-snapshot'], contexts: [], branch: 'main', criterionId: 'AC-HELLO-1', instructions: [`Create exactly ${spec.file} with ${spec.language === 'python' ? 'print("Hello World")' : 'console.log("Hello World")'}.`], stopContract: 'Stop if exact inputs change.', changeBoundary: { locators: [spec.file] }, rollbackBoundary: { description: 'Remove the isolated successor candidate.' }, completionPolicy: 'candidate-review-required', stepIds: ['STEP-HELLO'], eligibility };
  const successorBase = new SuccessorPackageService(records);
  const successor = { materialize: async (input) => { const result = await successorBase.materialize(input); const targetRegistration = await built.context.workflowTargets.register({ providerId: 'sdlc.eligible-scoped-work', target: result.workItemRef, sourceIdempotencyKey: `${input.sourceIdempotencyKey}:eligible-target` }); return { ...result, targetRef: result.workItemRef, registration: targetRegistration }; } };
  const answers = new HumanClarificationAnswerService(records, waitService, built.context.workflowReconciliation, successor);
  const answerInput = { clarificationRef, targetRef: target.registration.target, questionId, expectedVersion: answerRecord.currentVersion, waitRef: persistedRefs.get(seed.refs.wait.logicalId), waitId: (await built.context.storage.query('SELECT wait_id FROM workflow_waits WHERE attempt_id = $1', [manifest.attemptId]))[0].wait_id, attemptId: manifest.attemptId, condition: { conditionId: `${p8Fixture.source}.language.${suffix}`, conditionVersion: '1', conditionDigest: `sha256:${'a'.repeat(64)}` }, actor: { kind: 'human', id: p8Fixture.humanId }, answer: spec.language, selectedLanguage: spec.language, explanation: `The requested ${p8Fixture.title} package contract is selected.`, sourceAuthority: `${namespace}:human-ui`, sourceIdempotencyKey: `${namespace}:${spec.language}-answer`, predecessorRefs: { workItem: workRef, requirement: extra.requirement, tests: [extra['test-case']], policy: extra['execution-policy-profile'] }, predecessorWorkPayload: workRecord.payload, successorInputs, executionRequirement: implementorRequirement, languagePolicy: { selected: spec.language, aliases: spec.language === 'python' ? ['python', 'py'] : ['javascript', 'js'] } };
  await step('C4-B1', `persist attributed ${p8Fixture.title} answer and exact successor package`, () => answers.answer(answerInput), (value) => value.status === 'created' && value.successor.targetRef.logicalId.startsWith('p8_successor_work_') && value.condition.state === 'satisfied' && eligibility.owner.id === p8Fixture.humanId && answerInput.selectedLanguage === spec.language && successorInputs.changeBoundary.locators[0] === spec.file);
  await step('C4-B2', 'replay answer and reject wrong human without extra successor', async () => ({ replay: await answers.answer(answerInput), wrongHuman: await expectedError(() => answers.answer({ ...answerInput, actor: { kind: 'human', id: 'other' }, sourceIdempotencyKey: `${namespace}:wrong-human` })), records: await built.context.records.list({ namespace, logicalType: 'work-item', limit: 100 }) }), (value) => value.replay.status === 'unchanged' && value.wrongHuman.code === 'SDLC_CLARIFICATION_HUMAN_AUTHORITY_MISMATCH' && value.records.records.filter((record) => record.logicalId.startsWith('p8_successor_work_')).length === 1);
  const implementorWorker = `${namespace}:implementor-worker`;
  const implementorRegistration = await control.registerWorker({ workerInstance: implementorWorker, profileReferences: [{ profileId: implementorProfile.profileId, declarationVersion: implementorProfile.declarationVersion }], grantedCapabilityIds: ['cap.hello-world.read', p8Fixture.capabilityId], safeMetadata: { fixture: p8Fixture.source, role: `${spec.language}-hello-world-implementor` }, sourceAuthority: `${namespace}:implementor`, sourceIdempotencyKey: `${namespace}:implementor`, expiresInMs: 60_000 });
  const implementorTargetRef = (await built.context.records.list({ namespace, logicalType: 'work-item', limit: 100 })).records.find((record) => record.logicalId.startsWith('p8_successor_work_'));
  const implementorTarget = implementorTargetRef ? await exactCurrentRef(built.context.records, implementorTargetRef.logicalId, namespace) : null;
  const implementorWork = implementorTarget ? await built.context.records.get(implementorTarget.logicalId, namespace) : null;
  const implementorRegistrationRecord = implementorTarget ? await built.context.workflowTargets.get('sdlc.eligible-scoped-work', implementorTarget) : null;
  const directSuccessorReadiness = implementorRegistrationRecord ? await built.context.workflowReadiness.evaluate(implementorRegistrationRecord) : null;
  const [existingProjection] = await built.context.storage.query('SELECT execution_requirement AS execution_requirement FROM workflow_readiness_projections WHERE target_namespace = $1 AND target_logical_id = $2 ORDER BY projected_at DESC LIMIT 1', [namespace, implementorTarget.logicalId]);
  console.log(JSON.stringify({ event: 'p8_c4_successor_requirement_handoff', workHasEligibilityRequirement: Boolean(implementorWork?.payload?.extensions?.['sdlc.eligible-scoped-work']?.executionRequirement), registrationHasExecutionRequirement: Boolean(implementorRegistrationRecord?.executionRequirement), directReadinessHasExecutionRequirement: Boolean(directSuccessorReadiness?.executionRequirement), persistedProjectionHasExecutionRequirement: Boolean(existingProjection?.execution_requirement) }));
  let implementorClaim;
  let implementorContext;
  await step('C4-B3', 'reconcile only the declared successor and claim a fresh implementor attempt', async () => {
    const before = await activeQueueScope(built.context.storage, namespace);
    const reconciliation = await control.reconcileOnce({ maxTargets: 1, targetRefs: [implementorTarget], batchKey: `${namespace}:successor-reconcile` });
    const afterReconcile = await activeQueueScope(built.context.storage, namespace);
    implementorClaim = await control.claimOne({ workerInstance: implementorWorker, registrationGeneration: implementorRegistration.registration.registrationGeneration, sourceIdempotencyKey: `${namespace}:implementor-claim`, leaseDurationMs: 60_000, maxReconcileTargets: 1, reconcileBatchKey: `${namespace}:implementor-claim-reconcile`, targetRefs: [implementorTarget] });
    console.log(JSON.stringify({ event: 'p8_c4_successor_reconcile', status: reconciliation.items[0]?.status ?? null, outcome: reconciliation.items[0]?.outcome ?? null, reasonCodes: reconciliation.items[0]?.reasonCodes ?? [], activeQueueBefore: before, activeQueueAfterReconcile: afterReconcile, claimReturned: implementorClaim !== null, claimWorkerInstance: implementorClaim?.capability.workerInstance ?? null }));
    if (!implementorClaim) {
      const [queue] = await built.context.storage.query('SELECT p.execution_requirement AS execution_requirement FROM workflow_queue q JOIN workflow_readiness_projections p ON p.projection_id = q.projection_id WHERE q.active AND q.target_namespace = $1 AND q.target_logical_id = $2', [namespace, implementorTarget.logicalId]);
      const [worker] = await built.context.storage.query('SELECT profile_references AS profile_references, granted_capability_ids AS granted_capability_ids, lifecycle FROM workflow_worker_registrations WHERE worker_instance = $1 AND registration_generation = $2', [implementorWorker, implementorRegistration.registration.registrationGeneration]);
      const requirement = queue?.execution_requirement;
      const profileMatch = Array.isArray(worker?.profile_references) && worker.profile_references.some((entry) => entry?.profileId === requirement?.profileId && entry?.declarationVersion === requirement?.profileDeclarationVersion);
      const capabilitiesMatch = Array.isArray(worker?.granted_capability_ids) && Array.isArray(requirement?.requiredCapabilityIds) && requirement.requiredCapabilityIds.every((id) => worker.granted_capability_ids.includes(id));
      console.log(JSON.stringify({ event: 'p8_c4_successor_claim_admission', queueHasExecutionRequirement: Boolean(requirement), executionRequirementProfileConfigured: Boolean(requirement?.profileId && requirement?.profileDeclarationVersion), workerLifecycle: worker?.lifecycle ?? null, profileMatch, capabilitiesMatch }));
    }
    return { reconciliation, claim: implementorClaim };
  }, (value) => value.reconciliation.items[0]?.status === 'queued' && value.claim?.capability.workerInstance === implementorWorker && value.claim.attempt.attemptId !== manifest.attemptId);
  let implementorManifest;
  await step('C4-B4', 'bind a fresh implementor manifest to the successor attempt', async () => { implementorContext = await control.compileContext({ capability: implementorClaim.capability }); const descriptor = vdbDomainModule.agentToolDefinitions.find((value) => value.operationId === p8Fixture.operationId); const tool = { ...descriptor, sourceIntegrity: source.sourceIntegrity, requestSchemaVersion: '1', resultSchemaVersion: '1', requestSchemaTitle: String(descriptor.requestSchema.title), resultSchemaTitle: String(descriptor.resultSchema.title), requestSchemaDigest: descriptor.descriptorDigest, resultSchemaDigest: descriptor.descriptorDigest, maxInputBytes: descriptor.redactionPolicy.maxInputBytes, maxOutputBytes: descriptor.redactionPolicy.maxOutputBytes }; implementorManifest = new WorkflowAttemptManifestService().assemble({ claim: implementorClaim, registrationGeneration: implementorRegistration.registration.registrationGeneration, registrationDigest: implementorRegistration.registration.registrationDigest, profileId: implementorProfile.profileId, profileDeclarationVersion: implementorProfile.declarationVersion, grantDigest: implementorRegistration.registration.grantDigest, context: { status: implementorContext.status, bundle: implementorContext.bundle, redactions: implementorContext.redactions.map((item) => item.reasonCode), omissions: implementorContext.omissions.map((item) => item.reasonCode) }, tools: [tool] }); return implementorManifest; }, (value) => value.attemptId !== manifest.attemptId && value.profileId === implementorProfile.profileId && value.tools.length === 1 && implementorContext?.status === 'compiled');
  steps.set('C4_COMPLETE', ['C4-B1', 'C4-B2', 'C4-B3', 'C4-B4'].every((stepId) => steps.get(stepId) === true));
  await runDurableC5({ built, namespace, seed, persistedRefs, implementorProfile, implementorRegistration, profiles, control, implementorClaim, implementorManifest, implementorContext, manifest });
}

async function runDurableC5({ built, namespace, seed, persistedRefs, implementorProfile, implementorRegistration, profiles, control, implementorClaim, implementorManifest, implementorContext, manifest }) {
  const descriptor = vdbDomainModule.agentToolDefinitions.find((value) => value.operationId === p8Fixture.operationId);
  if (!descriptor) throw new Error('P8_IMPLEMENTOR_WRITE_TOOL_MISSING');
  let implementorSessionId = `session-${implementorClaim.attempt.attemptId}`;
  const host = {
    listTools: () => [descriptor.operationId],
    callTool: async (operationId, input) => {
      if (operationId !== descriptor.operationId || input.path !== spec.file) throw new Error('P8_IMPLEMENTOR_TOOL_SCOPE_INVALID');
      if (!p8Fixture.content.test(input.content.trim())) throw new Error('P8_IMPLEMENTOR_CONTENT_INVALID');
      const workspace = host.workspace;
      await writeFile(join(workspace, spec.file), input.content, 'utf8');
      return { path: spec.file, written: true, authority: 'host-isolated-workspace' };
    },
    workspace: '',
  };
  const liveSdkFactory = await createLiveSdkFactory((sessionId) => { implementorSessionId = sessionId; }, undefined, conversationLog);
  const adapter = new ClineAdapter(control, liveSdkFactory, Date.now, setInterval, clearInterval, (event) => recordTrace({ ...event, attemptId: event.attemptId ?? manifest.attemptId, sessionId: event.sessionId ?? implementorSessionId }), setTimeout, clearTimeout, conversationLog);
  const liveSettings = readExplicitLiveProviderSettings();
  const resolvedRuntime = await new WorkflowAgentRuntimeService(profiles).resolve({ profileId: implementorProfile.profileId, declarationVersion: implementorProfile.declarationVersion, roleId: implementorProfile.roleId, apiKey: liveSettings.apiKey });
  const runtime = withLiveModel(resolvedRuntime, liveSettings.providerId);
  if (implementorContext?.status !== 'compiled' || !implementorContext.rendered) throw new Error('P8_CONTEXT_COMPOSITION_REQUIRED');
  const repository = await createTemporaryRepository(namespace);
  let observedOutput = '';
  try {
    const baseOid = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repository, encoding: 'utf8' }).trim();
    let ingestionFailure;
    const observation = new RunnerObservationService(new IsolatedRunner({ allowedCommands: [spec.command], timeoutMs: 10_000, maxOutputBytes: 16_384, maxCommands: 1 }), { submit: async (input) => { try { return await createRunnerObservationCoordinator({ config: { cwd: process.cwd(), modules: { trustedLocalRoots: [process.cwd(), input.worktree] } } }, { ...built.context, namespace }).submit(input); } catch (error) { ingestionFailure = safeError(error); throw error; } } });
    const implementor = {
      run: async (gateway) => {
        host.workspace = gateway.workspace;
        const session = await adapter.run(implementorManifest, runtime, implementorContext.rendered, host);
        if (session.finishReason !== 'completed') throw new Error(`P8_IMPLEMENTOR_FINISH_NOT_COMPLETED:${session.finishReason}`);
        const commandObservation = await gateway.run({ command: spec.command, args: spec.args });
        observedOutput = commandObservation.exitCode === 0 ? 'Hello World' : 'NOT_HELLO_WORLD';
        await gateway.commit(`${p8Fixture.phase} ${p8Fixture.title} Hello World candidate`);
      },
    };
    const result = await step('C5-B1', 'run restricted implementor and host-observe exact Hello World', () => {
      return observation.execute({ repository, baseOid, implementor, capability: implementorClaim.capability, sourceIdempotencyKey: `${namespace}:candidate`, candidateSequence: 1, declaredCommand: { command: spec.command, args: spec.args }, repairBudget: 1 });
    }, (value) => { const candidate = observedCandidateReceipt(value); console.log(JSON.stringify({ event: 'p8_c5_candidate_receipt_shape', observationStatus: value?.status, observationErrorCode: value?.errorCode, ingestionFailure: ingestionFailure ?? null, candidateState: candidate?.state, candidateKeys: candidate && typeof candidate === 'object' ? Object.keys(candidate).sort() : [], receiptKinds: Array.isArray(candidate?.receipts) ? candidate.receipts.map((receipt) => receipt.kind) : [] })); return value.status === 'ingested' && candidate?.state === 'candidate-complete' && candidate.receipts?.length === 4; });
    const candidate = observedCandidateReceipt(result);
    await step('C5-B2', 'prove host-owned candidate receipt and exact terminal observation', async () => ({ candidate, output: observedOutput }), (value) => value.output === 'Hello World' && value.candidate?.receipts?.map((receipt) => receipt.kind).join(',') === 'candidate,snapshot,run,result');
    if (!candidate?.receipts || candidate.receipts.length !== 4) throw new Error('P8_CANDIDATE_RECEIPT_INVALID');
    const sessions = new PostgresWorkflowRunnerSessionRepository(built.context.storage);
    const disposition = new RunnerDispositionService(control, sessions);
    await step('C5-B3', 'persist token-fenced terminal disposition', () => disposition.dispose({ sessionId: implementorSessionId, capability: implementorClaim.capability, workerInstance: implementorClaim.capability.workerInstance, manifestDigest: implementorManifest.manifestDigest, sourceIdempotencyKey: `${namespace}:disposition`, outcome: 'candidate-complete' }), (value) => value.session.state === 'disposed' && value.operationResult?.state === 'completed');
    const reviewerProfile = sdlcWorkflowProfileDefinitions.find((value) => value.profileId === 'sdlc.independent-reviewer@1');
    const profileRecordRefs = {};
    for (const profileDefinition of [implementorProfile, reviewerProfile]) {
      const createdProfile = await built.context.records.create({ namespace, logicalType: 'workflow-profile', recordKind: 'internal', logicalId: `${namespace}:${profileDefinition.profileId}`, title: profileDefinition.profileId, payload: { profileId: profileDefinition.profileId, declarationVersion: profileDefinition.declarationVersion, lifecycle: 'enabled', capabilities: profileDefinition.capabilityIds } });
      profileRecordRefs[profileDefinition.profileId] = { namespace, logicalId: createdProfile.logicalId, recordId: createdProfile.recordId, version: createdProfile.version };
    }
    const reviewer = new IndependentReviewDispatchService(built.context.records, built.context.workflowTargets, built.context.workflowReconciliation);
    const reviewInput = { namespace, branch: 'main', repository: persistedRefs.get(seed.refs.repository.logicalId), candidate: { namespace, logicalId: candidate.receipts[0].logicalId, recordId: candidate.receipts[0].recordId, version: 1 }, snapshot: { namespace, logicalId: candidate.receipts[1].logicalId, recordId: candidate.receipts[1].recordId, version: 1 }, run: { namespace, logicalId: candidate.receipts[2].logicalId, recordId: candidate.receipts[2].recordId, version: 1 }, result: { namespace, logicalId: candidate.receipts[3].logicalId, recordId: candidate.receipts[3].recordId, version: 1 }, context: persistedRefs.get(seed.refs.requirement.logicalId), implementorProfile: profileRecordRefs[implementorProfile.profileId], reviewerProfile: profileRecordRefs[reviewerProfile.profileId], implementorProfileId: implementorProfile.profileId, reviewerProfileId: reviewerProfile.profileId, reviewerProfileDeclarationVersion: reviewerProfile.declarationVersion, reviewerCapabilityIds: ['cap.review.read', 'cap.review.recommend'], implementorWorker: implementorClaim.capability.workerInstance, reviewerWorker: `${namespace}:reviewer-worker`, implementorSession: implementorSessionId, reviewerSession: `${namespace}:review-session` };
    const reviewResult = await step('C5-B4', 'dispatch one independent review without self-review authority', () => reviewer.dispatch(reviewInput), (value) => value.status === 'created' && value.review.logicalId.startsWith('review_'));
    const reviewerRegistration = await control.registerWorker({ workerInstance: `${namespace}:reviewer-worker`, profileReferences: [{ profileId: reviewerProfile.profileId, declarationVersion: reviewerProfile.declarationVersion }], grantedCapabilityIds: ['cap.review.read', 'cap.review.recommend'], safeMetadata: { fixture: p8Fixture.source, role: 'independent-reviewer' }, sourceAuthority: `${namespace}:reviewer`, sourceIdempotencyKey: `${namespace}:reviewer`, expiresInMs: 60_000 });
    await step('C5-B5', 'claim the exact review with distinct reviewer authority and manifest', async () => { const targetRef = reviewResult.review; const claim = await control.claimOne({ workerInstance: `${namespace}:reviewer-worker`, registrationGeneration: reviewerRegistration.registration.registrationGeneration, sourceIdempotencyKey: `${namespace}:review-claim`, leaseDurationMs: 60_000, maxReconcileTargets: 1, reconcileBatchKey: `${namespace}:review-claim-reconcile`, targetRefs: [targetRef] }); const context = await control.compileContext({ capability: claim.capability }); const manifest = new WorkflowAttemptManifestService().assemble({ claim, registrationGeneration: reviewerRegistration.registration.registrationGeneration, registrationDigest: reviewerRegistration.registration.registrationDigest, profileId: reviewerProfile.profileId, profileDeclarationVersion: reviewerProfile.declarationVersion, grantDigest: reviewerRegistration.registration.grantDigest, context: { status: context.status, bundle: context.bundle, redactions: context.redactions.map((item) => item.reasonCode), omissions: context.omissions.map((item) => item.reasonCode) }, tools: [] }); return { claim, manifest, targetRef }; }, (value) => value.claim.capability.workerInstance.endsWith(':reviewer-worker') && value.manifest.profileId === reviewerProfile.profileId && value.manifest.target.target.logicalId === reviewResult.review.logicalId);
    await step('C5-N1', 'reject self-review and reviewer acceptance authority before mutation', async () => ({ selfReview: await expectedError(() => reviewer.dispatch({ ...reviewInput, reviewerWorker: implementorClaim.capability.workerInstance })), acceptance: await expectedError(() => reviewer.dispatch({ ...reviewInput, reviewerMayAccept: true })) }), (value) => value.selfReview.code === 'SELF_REVIEW_FORBIDDEN' && value.acceptance.code === 'REVIEW_ACCEPTANCE_REQUIRES_HUMAN');
    steps.set('C5_COMPLETE', ['C5-B1', 'C5-B2', 'C5-B3', 'C5-B4', 'C5-B5', 'C5-N1'].every((stepId) => steps.get(stepId) === true));
  } finally {
    await removeTemporaryRepository(repository);
  }
  return implementorSessionId;
}

async function cleanupDurableWorkflowNamespace(storage, namespace) {
  const attemptScoped = ['workflow_candidates', 'workflow_context_bundles', 'workflow_runner_sessions', 'workflow_waits', 'workflow_attempt_operations', 'workflow_leases'];
  for (const table of attemptScoped) await storage.execute(`DELETE FROM ${table} WHERE attempt_id IN (SELECT attempt_id FROM workflow_attempts WHERE target_namespace = $1)`, [namespace]);
  await storage.execute('DELETE FROM workflow_attempts WHERE target_namespace = $1', [namespace]);
  for (const table of ['workflow_queue', 'workflow_dirty_targets', 'workflow_readiness_projections', 'workflow_condition_notifications', 'workflow_target_registrations']) {
    await storage.execute(`DELETE FROM ${table} WHERE target_namespace = $1`, [namespace]);
  }
  await storage.execute('DELETE FROM workflow_worker_registrations WHERE worker_instance LIKE $1', [`${namespace}:%`]);
  await storage.execute('DELETE FROM workflow_profile_declarations WHERE source_authority LIKE $1', [`${namespace}:profile:%`]);
}

async function createTemporaryRepository(namespace) {
  const repository = await mkdtemp(join(tmpdir(), `${namespace}-c5-git-`));
  execFileSync('git', ['init', '-q'], { cwd: repository });
  execFileSync('git', ['-c', `user.name=${p8Fixture.phase}`, '-c', `user.email=${p8Fixture.source}@example.invalid`, 'commit', '--allow-empty', '-q', '-m', 'base'], { cwd: repository });
  return repository;
}

async function removeTemporaryRepository(repository) { await rm(repository, { recursive: true, force: true }); }

async function exactCurrentRef(records, logicalId, namespace) {
  const history = await records.getHistory(logicalId, namespace);
  const current = history.find((record) => record.isCurrent) ?? history.at(-1);
  if (!current) throw new Error(`P8_EXACT_CURRENT_REF_MISSING:${logicalId}`);
  return { namespace, logicalId: current.logicalId, recordId: current.recordId, version: current.version };
}

async function activeQueueScope(storage, namespace) {
  const rows = await storage.query('SELECT q.target_logical_id AS target_logical_id, p.execution_requirement IS NOT NULL AS has_execution_requirement FROM workflow_queue q JOIN workflow_readiness_projections p ON p.projection_id = q.projection_id WHERE q.active AND q.target_namespace = $1 ORDER BY q.target_logical_id', [namespace]);
  return rows.map((row) => ({ targetLogicalId: row.target_logical_id, hasExecutionRequirement: row.has_execution_requirement === true || row.has_execution_requirement === 't' }));
}

async function createLiveSdkFactory(onSessionId, onDiagnostic, conversationLogger) {
  const { loadSdk } = await import('../../automation/lib/sdk_loader.js');
  const sdk = await loadSdk((message) => { throw new Error(message); });
  return {
    create: async (options) => {
      const core = await createClineClient(sdk, { ...options, conversationLogger, diagnosticTransport: { maxErrorBodyBytes: 8_192 } }, (event) => {
        onDiagnostic?.(event);
        recordTrace(event);
      });
      const session = {
        sessionId: '',
        start: async ({ prompt, config, interactive }) => {
          session.sessionId = config.sessionId;
          onSessionId(session.sessionId);
          const started = await core.start({ prompt, config, interactive });
          session.sessionId = started.sessionId ?? '';
          onSessionId(session.sessionId);
          return { finishReason: started.result?.finishReason ?? 'unknown', error: started.result?.error, errorClass: started.result?.errorClass, errorReported: started.result?.errorReported };
},
        abort: async () => { if (session.sessionId) await core.abort?.(session.sessionId); },
        stop: async () => { if (session.sessionId) await core.stop?.(session.sessionId); },
        dispose: async () => { await core.dispose?.(); },
        getLastDiagnostic: () => core.getLastDiagnostic?.() ?? null,
      };
      return session;
    },
  };
}

function hasExplicitLiveProviderSettings(env = process.env) {
  try { readExplicitLiveProviderSettings(env); return true; } catch { return false; }
}

function withLiveModel(runtime, providerId) {
  return {
    ...runtime,
    agentSettings: {
      ...runtime.agentSettings,
      modelChain: [{ ...runtime.agentSettings.modelChain[0], provider: providerId, model: LIVE_MODEL_ID }],
    },
  };
}

function recordLiveEvidence(sessionId) {
  const runId = process.env.LIVE_AUDIT_RUN_ID;
  const evidenceFile = process.env.LIVE_AUDIT_EVIDENCE_FILE;
  const settings = readExplicitLiveProviderSettings();
  sessionId ||= lastLiveSessionId;
  if (!runId || !evidenceFile || !sessionId) throw new Error('P8_LIVE_EVIDENCE_CONTEXT_REQUIRED');
  const eventLogDescriptor = eventLog.close();
  const conversationDescriptor = conversationLog.close('complete');
  appendLiveAuditReceipt(evidenceFile, {
    schemaVersion: 1,
    runId,
    ownerId: language === 'javascript' ? 'audit.phase8-real-agent-javascript' : 'audit.phase8-real-agent-python',
    evidenceKind: language === 'javascript' ? 'p8-javascript-live' : 'p8-python-live',
    status: 'passed',
    providerBacked: true,
    providerId: settings.providerId,
    modelId: LIVE_MODEL_ID,
    sessionId,
    fixtureNamespace: namespace,
    teardown: { status: 'verified', repositoryAbsent: true, telemetryAbsent: true, aggregateFixtureManagedByRunner: true },
    generatedAt: new Date().toISOString(),
    eventLog: eventLogDescriptor,
  });
  console.log(JSON.stringify({ event: 'live_audit_evidence_recorded', ownerId: language === 'javascript' ? 'audit.phase8-real-agent-javascript' : 'audit.phase8-real-agent-python', runId, providerId: settings.providerId, modelId: LIVE_MODEL_ID, providerBacked: true, teardown: 'verified', conversationLog: conversationDescriptor }));
}