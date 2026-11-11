#!/usr/bin/env node
import { randomUUID, createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditDatabaseFromArgv } from '../auditConfiguration.js';
import { readExplicitLiveProviderSettings, loadSdk } from '../../automation/lib/sdk_loader.js';
import { createClineClient } from '../../automation/lib/cline_sdk_client.js';
import { ClineConversationLogger } from '../../src/runner/ClineConversationLogger.mjs';
import { createLiveAuditEventLog } from '../live_audit_event_log.js';
import { appendLiveAuditReceipt } from '../live_audit_evidence.js';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { createContext } from '../../src/core/cli/ContextFactory.ts';
import { InMemoryModuleRegistry } from '../../src/core/modules/moduleRegistry.ts';
import { vdbDomainModule } from '../../modules/sdlc/index.mjs';
import { sdlcAgentToolDefinitions } from '../../modules/sdlc/src/AgentToolDefinitions.mjs';
import { sdlcWorkflowProfileDefinitions } from '../../modules/sdlc/src/WorkflowProfileDefinitions.mjs';
import { submitArchitectureProposal } from '../../modules/sdlc/src/ArchitectureProposalService.mjs';
import { architectureProposerAgentWork } from '../../modules/sdlc/src/agent-work/architectureProposer.agentWork.mjs';
import { PostgresWorkflowProfileRepository } from '../../src/core/workflow/PostgresWorkflowProfileRepository.ts';
import { WorkflowProfileService } from '../../src/core/workflow/WorkflowProfileService.ts';
import { PostgresWorkflowWorkerRepository } from '../../src/core/workflow/WorkflowWorkerRepository.ts';
import { WorkflowWorkerService } from '../../src/core/workflow/WorkflowWorkerService.ts';
import { PostgresWorkflowAttemptRepository } from '../../src/core/workflow/PostgresWorkflowAttemptRepository.ts';
import { PostgresWorkflowContextBundleRepository } from '../../src/core/workflow/PostgresWorkflowContextBundleRepository.ts';
import { WorkflowContextProviderRegistry } from '../../src/core/workflow/WorkflowContextProviderRegistry.ts';
import { WorkflowContextService } from '../../src/core/workflow/WorkflowContextService.ts';
import { WorkflowLeaseService } from '../../src/core/workflow/WorkflowLeaseService.ts';
import { WorkflowRunnerControlService } from '../../src/core/workflow/WorkflowRunnerControlService.ts';
import { WorkflowAttemptManifestService, projectSelectedWorkflowToolManifestEntries } from '../../src/core/workflow/WorkflowAttemptManifestService.ts';
import { WorkflowAgentRuntimeService } from '../../src/core/workflow/WorkflowAgentRuntimeService.ts';
import { PostgresWorkflowWaitRepository } from '../../src/core/workflow/WorkflowWaitRepository.ts';
import { WorkflowWaitService } from '../../src/core/workflow/WorkflowWaitService.ts';
import { RecordServiceWorkflowTargetRecordReader } from '../../src/core/workflow/RecordServiceWorkflowTargetRecordReader.ts';
import { PullWorker } from '../../src/runner/PullWorker.ts';
import { ClineAdapter } from '../../src/runner/ClineAdapter.ts';
import { AgentWorkDefinitionAdmission } from '../../src/core/agentWork/index.ts';
import { validateAgentToolDefinitions } from '../../src/core/modules/agentToolDefinitions.ts';

const ownerId = 'audit.phase9.architecture-proposal-live';
const profileId = 'sdlc.architecture-proposer@1';
const roleId = 'sdlc.architecture-proposer';
const modelId = 'openai/gpt-5.6-luna';
const auditDatabase = auditDatabaseFromArgv(process.argv);
const strict = process.argv.includes('--strict');
const allowLive = process.argv.includes('--allow-live-agents');
const runId = process.env.LIVE_AUDIT_RUN_ID;
const evidenceFile = process.env.LIVE_AUDIT_EVIDENCE_FILE;
const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
const namespace = `p967live_${suffix}`;
const workerId = `${namespace}:worker`;
const sourceAuthority = `p967live-${namespace}`;
const root = fileURLToPath(new URL('../..', import.meta.url));
const providerSettings = tryReadLiveSettings();
const steps = [];
let storage;
let built;
let runtime;
let eventLog;
let conversationLogger;
let graph;

console.log(`P9-67 architecture-proposal live owner mode=${allowLive ? 'live-opt-in' : strict ? 'strict' : 'report'}`);
console.log('Scope: provider-backed restricted architecture-proposal role with exact current context and bounded proposal output.');
step('H1', 'live owner is explicitly selected', allowLive);
step('H2', 'explicit shared provider/API configuration and fixed owner model are present without logging values', Boolean(providerSettings) && providerSettings.providerId === 'openrouter' && modelId === 'openai/gpt-5.6-luna', !providerSettings);
step('H3', 'aggregate supplies current-run evidence context', !allowLive || Boolean(runId && evidenceFile), !runId || !evidenceFile);

if (allowLive && providerSettings && runId && evidenceFile) {
  try {
    runtime = await createRuntime(providerSettings);
    step('B1', 'admit the exact architecture-proposer profile and two bounded tools', runtime.profile?.roleId === roleId && runtime.tools.length === 2 && runtime.tools.every((tool) => tool.profileId === profileId && Object.values(tool.deniedAuthority).every((value) => value === false)));
    const session = await runtime.run(`${runtime.context.rendered}\n\n## source-reference rule\nFor every alternative, sourceRefs must copy exact refs only from the current driverRefs, requirementRefs, and riskRefs. Do not include repositoryRef or the work target in sourceRefs.`);
    step('B2', 'complete a provider-backed Cline session through the claimed Workflow manifest', session.finishReason === 'completed' && session.cleanedUp && runtime.hostCalls.includes('sdlc.architecture-proposer.read-bounded-context@1') && runtime.hostCalls.includes('sdlc.architecture-proposer.propose@1'));
    step('B3', 'receive deterministic host validation of bounded alternatives without selection authority', runtime.proposal?.status === 'accepted' && runtime.proposal.authority === 'deterministic-validation-required' && !hasForbiddenAuthorityKey(runtime.proposal));
    graph = await captureObjectGraph(runtime);
    step('B4', 'capture the post-success object graph before fixture teardown', graph.records.length > 0 && graph.workflow.targetRegistrations.length === 1 && graph.workflow.attempts.length === 1 && graph.proposal.status === 'accepted');
    eventLog.record({ event: 'live_object_graph', namespace: graph.namespace, records: graph.records, relationships: graph.relationships, workflow: graph.workflow, proposalStatus: graph.proposal.status });
    const teardown = await runtime.teardown();
    runtime = undefined;
    step('T1', 'verify generated PostgreSQL fixture absence after live success', teardown.absent === true);
    if (!steps.every((entry) => entry.passed) || !graph) throw new Error('P9_ARCHITECTURE_PROPOSAL_LIVE_NOT_PROVEN');
    const eventDescriptor = eventLog.close();
    conversationLogger.close('complete');
    appendLiveAuditReceipt(evidenceFile, { schemaVersion: 1, runId, ownerId, evidenceKind: 'p9-architecture-proposal-live', status: 'passed', providerBacked: true, providerId: providerSettings.providerId, modelId, sessionId: session.sessionId, fixtureNamespace: namespace, teardown: { status: 'verified', repositoryAbsent: true, telemetryAbsent: true, aggregateFixtureManagedByRunner: true }, generatedAt: new Date().toISOString(), eventLog: eventDescriptor });
    step('E1', 'persist the validated current-run live receipt', true);
    console.log(`LIVE_OBJECT_GRAPH ${JSON.stringify(graph)}`);
  } catch (error) {
    console.log(`BLOCKED P9_ARCHITECTURE_PROPOSAL_LIVE_SESSION: ${safeError(error)}`);
    eventLog?.close();
    conversationLogger?.close('failed');
  } finally {
    await runtime?.teardown?.().catch(() => undefined);
    eventLog?.close();
    conversationLogger?.close('aborted');
  }
} else {
  console.log('BLOCKED P9_ARCHITECTURE_PROPOSAL_LIVE_CONFIGURATION: explicit live session evidence is unavailable; no provider was contacted.');
}

const success = steps.every((entry) => entry.passed) && steps.some((entry) => entry.id === 'T1' && entry.passed);
console.log(`${success ? 'PROVEN' : 'NOT PROVEN'} P9_67_LIVE_ARCHITECTURE_PROPOSAL [H1, H2, H3, B1, B2, B3, B4, T1]`);
console.log(`Audit result: ${success ? 'PASS' : 'BLOCKED'}`);
if (strict && !success) process.exit(1);

async function createRuntime(settings) {
  const config = { provider: 'postgresql', database: { host: auditDatabase.host, port: Number(auditDatabase.port), database: auditDatabase.database, user: auditDatabase.user, password: auditDatabase.password, ssl: auditDatabase.ssl }, embedding: { provider: 'openrouter', model: 'test', apiKey: 'test', dimensions: 1536 }, logging: { level: 'error', format: 'text' }, modules: { trustedLocalRoots: [], allowPackageResolution: false, requiredIntegrity: true, installCandidates: [] }, resolvedAt: new Date(), cwd: root };
  storage = new PostgresStorageProvider(config);
  await storage.migrate();
  const registry = new InMemoryModuleRegistry();
  const source = { moduleId: 'sdlc', moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: join(root, 'modules', 'sdlc'), canonicalSourceLocation: join(root, 'modules', 'sdlc'), entrypoint: 'index.mjs', sourceIntegrity: `sha256:${'b'.repeat(64)}`, apiVersion: 1 };
  registry.register({ module: vdbDomainModule, source });
  built = createContext({ config, storage, namespace, moduleRegistry: registry, dryRun: false, jsonMode: true });
  await built.context.namespaces.create(namespace, 'P9-67 live architecture proposal fixture');
  await built.context.moduleInstallations.install({ moduleId: 'sdlc', namespace });
  const refs = await seedFixture(built.context);
  const profiles = new WorkflowProfileService(new PostgresWorkflowProfileRepository(storage));
  const profile = sdlcWorkflowProfileDefinitions.find((entry) => entry.profileId === profileId);
  await profiles.declare({ ...profile, sourceAuthority, sourceIdempotencyKey: `${sourceAuthority}:profile` });
  const workers = new WorkflowWorkerService(profiles, new PostgresWorkflowWorkerRepository(storage));
  const registration = await workers.register({ workerInstance: workerId, profileReferences: [{ profileId, declarationVersion: 1 }], grantedCapabilityIds: ['cap.architecture.read', 'cap.architecture.propose'], safeMetadata: { runnerVersion: 'p9-67-live', hostClass: 'live-architecture-proposer' }, sourceAuthority, sourceIdempotencyKey: `${sourceAuthority}:worker`, expiresInMs: 60_000 });
  const attempts = new PostgresWorkflowAttemptRepository(storage);
  const registryControl = new WorkflowRunnerControlService(built.context.workflowReconciliation, new WorkflowLeaseService(attempts, built.context.workflowReadiness), new WorkflowContextService(new WorkflowContextProviderRegistry(registry), new RecordServiceWorkflowTargetRecordReader(built.context.records, built.context.relationships), new PostgresWorkflowContextBundleRepository(storage, attempts)), new WorkflowWaitService(new PostgresWorkflowWaitRepository(storage)), built.context.workflowCandidates, workers);
  const definition = sdlcWorkflowProfileDefinitions.find((entry) => entry.profileId === profileId);
  const tools = sdlcAgentToolDefinitions.filter((entry) => entry.profileId === profileId);
  validateAgentToolDefinitions(tools, source, new Set([`${profileId}:1`]));
  await built.context.workflowTargets.register({ providerId: 'sdlc.architecture-proposal', target: refs.work, sourceIdempotencyKey: `${sourceAuthority}:target` });
  const reconciliation = await registryControl.reconcileOnce({ maxTargets: 1, batchKey: `${sourceAuthority}:admission`, targetRefs: [refs.work] });
  const admissionItem = reconciliation.items[0];
  console.log(JSON.stringify({ event: 'p9_architecture_proposal_target_admission', outcome: admissionItem?.outcome, status: admissionItem?.status, reasonCodes: admissionItem?.reasonCodes ?? [] }));
  const pull = new PullWorker(registryControl, new WorkflowAttemptManifestService(), async (claim) => { const context = await registryControl.compileContext({ capability: claim.capability }); const active = await workers.getActive(workerId); return { registrationDigest: active.registrationDigest, profileId, profileDeclarationVersion: 1, grantDigest: active.grantDigest, context: { status: context.status, bundle: context.bundle, redactions: context.redactions.map((entry) => entry.reasonCode), omissions: context.omissions.map((entry) => entry.reasonCode) }, tools: projectSelectedWorkflowToolManifestEntries(tools, new Set(definition.allowedToolOperationIds)) }; });
  const manifest = await pull.claimOne({ workerInstance: workerId, registrationGeneration: registration.registration.registrationGeneration, sourceIdempotencyKey: `${sourceAuthority}:claim` });
  if (!manifest) throw new Error(`P9_ARCHITECTURE_PROPOSAL_TARGET_NOT_CLAIMED:${admissionItem?.outcome ?? 'unknown'}:${(admissionItem?.reasonCodes ?? []).join(',') || 'none'}`);
  const agentRuntime = await new WorkflowAgentRuntimeService(profiles).resolve({ profileId, declarationVersion: 1, roleId, apiKey: settings.apiKey });
  const conversationPath = process.env.LIVE_AUDIT_CONVERSATION_LOG_FILE ?? `/tmp/${runId}-architecture-proposal-conversation.jsonl`;
  conversationLogger = new ClineConversationLogger({ runId, ownerId, path: conversationPath });
  eventLog = createLiveAuditEventLog({ runId, ownerId, eventPath: process.env.LIVE_AUDIT_EVENT_LOG_FILE, metadataPath: process.env.LIVE_AUDIT_EVENT_LOG_METADATA_FILE });
  const sdk = await loadSdk((message) => { throw new Error(message); });
  const sdkFactory = { create: async (options) => { const core = await createClineClient(sdk, { ...options, conversationLogger, diagnosticTransport: { maxErrorBodyBytes: 8192 } }, (event) => { const safe = { event: event?.event, phase: event?.phase, operationId: event?.operationId, toolCalls: event?.toolCalls, finishReason: event?.finishReason, errorClass: event?.errorClass }; eventLog.record(safe); console.log(JSON.stringify(safe)); }); const session = { sessionId: '', start: async (input) => { session.sessionId = input.config.sessionId; const started = await core.start(input); session.sessionId = started.sessionId ?? session.sessionId; return { finishReason: started.result?.finishReason ?? 'unknown', error: started.result?.error, errorClass: started.result?.errorClass, errorReported: started.result?.errorReported }; }, abort: async () => { if (session.sessionId) await core.abort?.(session.sessionId); }, stop: async () => { if (session.sessionId) await core.stop?.(session.sessionId); }, dispose: async () => core.dispose?.(), getLastDiagnostic: () => core.getLastDiagnostic?.() ?? null }; return session; } };
  const context = await registryControl.compileContext({ capability: manifest.hostCapability });
  let proposal;
  const hostCalls = [];
  const host = { listTools: () => manifest.tools.map((entry) => entry.operationId), callToolWithContext: async (operationId, input, callContext) => { hostCalls.push(operationId); if (operationId.endsWith('.propose@1')) { proposal = submitArchitectureProposal(input, { attemptId: manifest.attemptId, sessionId: callContext.sessionId, profileId, profileDeclarationVersion: 1, contextDigest: manifest.context.inputDigest, targetRef: `${namespace}:${refs.work.logicalId}@${refs.work.recordId}`, branch: 'main', repository: refs.repository, sourceRefs: [refs.driver, refs.requirement, refs.risk] }); return proposal; } return { commonNamespace: namespace, referenceFormat: '{ namespace, logicalId, recordId, version }', repositoryRef: refs.repository, branch: 'main', driverRefs: [refs.driver], requirementRefs: [refs.requirement], riskRefs: [refs.risk], sourceDigest: digest('p9-55-driver-source'), authority: 'proposal-only' }; } };
  const adapter = new ClineAdapter(registryControl, sdkFactory, Date.now, setInterval, clearInterval, (event) => eventLog.record(event), setTimeout, clearTimeout, conversationLogger);
  return { storage, built, profiles, workers, control: registryControl, manifest, context, profile, tools, refs, host, hostCalls, proposal: undefined, adapter, agentRuntime, async run() { const result = await adapter.run(manifest, agentRuntime, context.rendered, host, 60_000); return { ...result, sessionId: result.sessionId }; }, async teardown() { await registryControl.release({ capability: manifest.hostCapability, sourceIdempotencyKey: `${sourceAuthority}:release` }).catch(() => undefined); const absence = await cleanup(storage, built); return absence; }, get proposal() { return proposal; } };
}

async function seedFixture(context) {
  const refs = { repository: exact('repository'), product: exact('product'), requirement: exact('requirement'), driver: exact('driver'), risk: exact('risk'), work: exact('work') };
  const repository = await context.records.create(record(refs.repository, 'repository', { canonicalUrl: 'https://example.invalid/p967.git', objectFormat: 'sha1', defaultBranch: 'main', provider: 'fixture' })); Object.assign(refs.repository, { recordId: repository.recordId, version: repository.version });
  const product = await context.records.create(record(refs.product, 'product', { kind: 'digital', status: 'active', productBoundary: { intendedUsers: [{ id: 'operator', description: 'One operator.' }], desiredOutcome: { statement: 'Compare bounded architecture options.', observableResult: 'Proposal material is inspectable.' }, v1Inclusions: [{ id: 'architecture', description: 'Compare architecture alternatives.' }], explicitExclusions: [{ id: 'deployment', description: 'Deployment is outside this step.' }], authority: { kind: 'human', id: 'product-owner' }, repositoryDisposition: { state: 'bound', repository: refs.repository, branch: 'main' } } })); Object.assign(refs.product, { recordId: product.recordId, version: product.version });
  const requirement = await context.records.create(record(refs.requirement, 'requirement', { kind: 'functional', status: 'approved', acceptanceCriteria: [{ id: 'AC-P967', statement: 'Compare bounded architecture alternatives.' }] })); Object.assign(refs.requirement, { recordId: requirement.recordId, version: requirement.version });
  const driver = await context.records.create(record(refs.driver, 'decision', { kind: 'architecture', status: 'proposed', extensions: { 'sdlc.architecture-drivers': { drivers: [{ id: 'DRV-local', title: 'Local-first', qualityKind: 'quality', sources: [{ kind: 'requirement', ref: refs.requirement }], scenario: { stimulusContext: 'Intermittent connectivity.', affectedBehaviorQuality: 'Local operation.', response: 'Remain usable and recoverable.', assumptions: ['Small data'], measurementGaps: ['Recovery interval unknown'] } }] } } })); Object.assign(refs.driver, { recordId: driver.recordId, version: driver.version });
  const risk = await context.records.create(record(refs.risk, 'planning-issue', { kind: 'ambiguity', state: 'active', materiality: 'blocking', statement: 'Privacy scope requires review.', product: refs.product, owner: { kind: 'human', id: 'product-owner' }, sourceRefs: [refs.requirement], affectedRefs: [refs.requirement], affectedGates: ['architecture-ready'], ambiguity: { question: 'Which population is in scope?', rationale: 'Privacy behavior depends on the answer.' }, provenance: { producer: sourceAuthority, policyVersion: 'phase09@1', contextDigest: digest('risk') } })); Object.assign(refs.risk, { recordId: risk.recordId, version: risk.version });
  const work = await context.records.create(record(refs.work, 'work-item', { kind: 'task', status: 'open', extensions: { 'sdlc.repository-bound-planning': { product: refs.product, repository: refs.repository, branch: 'main', requirements: [refs.requirement], currentInputs: { productRef: refs.product, product: true, requirements: [refs.requirement] }, requirementsReady: { status: 'ready', gate: 'requirements-ready', inputDigest: digest('ready'), authoritative: false, persistent: false, repoLess: true, repositoryBinding: false, workflowEligible: false, executionAuthorized: false, citations: { product: refs.product, requirements: [refs.requirement], planningIssues: [refs.risk] }, blockers: [] }, executionRequirement: { requirementVersion: '1.0.0', requirementDigest: digest('requirement'), profileId, profileDeclarationVersion: 1, requiredCapabilityIds: ['cap.architecture.read', 'cap.architecture.propose'] } }, 'sdlc.architecture-proposal': { driverRefs: [refs.driver], requirementRefs: [refs.requirement], riskRefs: [refs.risk], sourceDigest: digest('source') } } })); Object.assign(refs.work, { recordId: work.recordId, version: work.version });
  return refs;
}

async function captureObjectGraph(current) {
  const records = await current.storage.query('SELECT logical_id AS "logicalId", logical_type AS "logicalType" FROM logical_records WHERE namespace = $1 ORDER BY logical_id', [namespace]);
  const relationships = await current.storage.query('SELECT category, relationship_type AS "relationshipType", from_ref_type AS "fromRefType", from_ref_id AS "fromRefId", to_ref_type AS "toRefType", to_ref_id AS "toRefId" FROM relationships WHERE namespace = $1 ORDER BY relationship_type, from_ref_id, to_ref_id', [namespace]);
  const workflow = { targetRegistrations: await current.storage.query('SELECT target_logical_id AS "targetLogicalId", provider_id AS "providerId" FROM workflow_target_registrations WHERE target_namespace = $1 ORDER BY target_logical_id', [namespace]), queue: await current.storage.query('SELECT target_logical_id AS "targetLogicalId" FROM workflow_queue WHERE target_namespace = $1 ORDER BY target_logical_id', [namespace]), attempts: await current.storage.query('SELECT attempt_id AS "attemptId", state, worker_instance AS "workerInstance" FROM workflow_attempts WHERE target_namespace = $1 ORDER BY attempt_id', [namespace]), bundles: await current.storage.query('SELECT attempt_id AS "attemptId", input_digest AS "inputDigest" FROM workflow_context_bundles WHERE attempt_id IN (SELECT attempt_id FROM workflow_attempts WHERE target_namespace = $1) ORDER BY attempt_id', [namespace]), workers: await current.storage.query('SELECT worker_instance AS "workerInstance", profile_references AS "profileReferences", granted_capability_ids AS "grantedCapabilityIds" FROM workflow_worker_registrations WHERE worker_instance = $1', [workerId]) };
  return { namespace, records, relationships, workflow, proposal: current.proposal };
}

async function cleanup(db, context) { await db.execute('DELETE FROM workflow_context_bundles WHERE attempt_id IN (SELECT attempt_id FROM workflow_attempts WHERE target_namespace = $1)', [namespace]).catch(() => undefined); await db.execute('DELETE FROM workflow_attempt_operations WHERE attempt_id IN (SELECT attempt_id FROM workflow_attempts WHERE target_namespace = $1)', [namespace]).catch(() => undefined); await db.execute('DELETE FROM workflow_leases WHERE attempt_id IN (SELECT attempt_id FROM workflow_attempts WHERE target_namespace = $1)', [namespace]).catch(() => undefined); await db.execute('DELETE FROM workflow_attempts WHERE target_namespace = $1', [namespace]).catch(() => undefined); await db.execute('DELETE FROM workflow_queue WHERE target_namespace = $1', [namespace]).catch(() => undefined); await db.execute('DELETE FROM workflow_readiness_projections WHERE target_namespace = $1', [namespace]).catch(() => undefined); await db.execute('DELETE FROM workflow_target_registrations WHERE target_namespace = $1', [namespace]).catch(() => undefined); await db.execute('DELETE FROM workflow_worker_registrations WHERE worker_instance = $1', [workerId]).catch(() => undefined); await db.execute('DELETE FROM workflow_profile_declarations WHERE source_authority = $1', [sourceAuthority]).catch(() => undefined); await context.context.namespaces.delete(namespace, true).catch(() => undefined); const output = { namespaces: await db.query('SELECT name FROM namespaces WHERE name = $1', [namespace]), records: await db.query('SELECT logical_id FROM logical_records WHERE namespace = $1', [namespace]), relationships: await db.query('SELECT relationship_type FROM relationships WHERE namespace = $1', [namespace]), targets: await db.query('SELECT target_logical_id FROM workflow_target_registrations WHERE target_namespace = $1', [namespace]), attempts: await db.query('SELECT attempt_id FROM workflow_attempts WHERE target_namespace = $1', [namespace]), bundles: await db.query('SELECT attempt_id FROM workflow_context_bundles WHERE attempt_id IN (SELECT attempt_id FROM workflow_attempts WHERE target_namespace = $1)', [namespace]), workers: await db.query('SELECT worker_instance FROM workflow_worker_registrations WHERE worker_instance = $1', [workerId]), profiles: await db.query('SELECT profile_id FROM workflow_profile_declarations WHERE source_authority = $1', [sourceAuthority]) }; await context.close().catch(() => undefined); await db.close().catch(() => undefined); return { absent: Object.values(output).every((rows) => rows.length === 0), output }; }
function exact(logicalId) { return { namespace, logicalId, recordId: `${logicalId}-v1`, version: 1 }; }
function record(ref, logicalType, payload) { return { namespace, logicalType, recordKind: 'internal', logicalId: ref.logicalId, title: `P9-67 ${logicalType}`, payload }; }
function digest(value) { return `sha256:${createHash('sha256').update(canonical(value), 'utf8').digest('hex')}`; }
function canonical(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(',')}}`; }
function step(id, title, passed, blocked = false) { steps.push({ id, passed: Boolean(passed) }); console.log(`${passed ? 'PASS' : blocked ? 'BLOCKED' : 'FAIL'} ${id}: ${title}`); }
function tryReadLiveSettings() { try { return readExplicitLiveProviderSettings(); } catch { return undefined; } }
function safeError(error) { return String(error?.message ?? error).replace(/(?:password|secret|token|api[_-]?key|credential|authorization)\s*[=:]\s*\S+/gi, '[REDACTED]').slice(0, 240); }
function hasForbiddenAuthorityKey(value) { if (Array.isArray(value)) return value.some(hasForbiddenAuthorityKey); if (!value || typeof value !== 'object') return false; return Object.entries(value).some(([key, child]) => /selectedTechnology|selectedOption|finalized|approved|readiness|evidence|dispatch/i.test(key) || hasForbiddenAuthorityKey(child)); }