import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PostgresStorageProvider } from '../../src/core/storage/postgres/PostgresStorageProvider.ts';
import { createContext } from '../../src/core/cli/ContextFactory.ts';
import { InMemoryModuleRegistry } from '../../src/core/modules/moduleRegistry.ts';
import { vdbDomainModule } from '../../modules/sdlc/index.mjs';
import { sdlcAgentToolDefinitions } from '../../modules/sdlc/src/AgentToolDefinitions.mjs';
import { sdlcWorkflowProfileDefinitions } from '../../modules/sdlc/src/WorkflowProfileDefinitions.mjs';
import { SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_ID } from '../../modules/sdlc/src/RepositoryBoundPlanningWorkflowTargetProvider.mjs';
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
import { validateAgentToolDefinitions } from '../../src/core/modules/agentToolDefinitions.ts';
import { submitRequirementAuthorProposal, validateRequirementAuthorProposal } from '../../modules/sdlc/src/RequirementAuthorProposalService.mjs';
import { cloneQualifiedRecordVersionRef } from '../../modules/sdlc/src/QualifiedRecordVersionRef.mjs';

const PROFILE_ID = 'sdlc.requirement-author@1';
const ROLE_ID = 'sdlc.requirement-author';
const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SOURCE = Object.freeze({
  moduleId: 'sdlc', moduleVersion: '1.0.0', sourceKind: 'local-path',
  sourceLocation: join(ROOT, 'modules', 'sdlc'), canonicalSourceLocation: join(ROOT, 'modules', 'sdlc'),
  entrypoint: 'index.mjs', sourceIntegrity: `sha256:${'b'.repeat(64)}`, apiVersion: 1,
});

export async function createRequirementAuthorRuntime({ config, namespace = `p9live_${randomUUID().replaceAll('-', '').slice(0, 12)}`, sdkFactory, apiKey, providerId = 'fake-provider', modelId = 'fake-model', trace = () => undefined, conversationLogger } = {}) {
  if (!config) throw new Error('P9_REQUIREMENT_AUTHOR_RUNTIME_CONFIG_REQUIRED');
  const storage = new PostgresStorageProvider(config);
  let built;
  let adapter;
  let disposed = false;
  const sourceAuthority = `p9live-${namespace}`;
  const workerId = `${namespace}:worker`;
  const refs = { repository: exact(namespace, 'repository'), product: exact(namespace, 'product'), requirement: exact(namespace, 'requirement'), work: exact(namespace, 'work') };
  try {
    await storage.migrate();
    const registry = new InMemoryModuleRegistry();
    registry.register({ module: vdbDomainModule, source: SOURCE });
    built = createContext({ config, storage, namespace, moduleRegistry: registry, dryRun: false, jsonMode: true });
    await built.context.namespaces.create(namespace, 'B0016 bounded requirement-author live fixture');
    await built.context.moduleInstallations.install({ moduleId: 'sdlc', namespace });
    await seedFixture(built.context, refs);

    const profiles = new WorkflowProfileService(new PostgresWorkflowProfileRepository(storage));
    const definition = sdlcWorkflowProfileDefinitions.find((value) => value.profileId === PROFILE_ID);
    if (!definition) throw new Error('P9_REQUIREMENT_AUTHOR_PROFILE_MISSING');
    await profiles.declare({ ...definition, sourceAuthority, sourceIdempotencyKey: `${sourceAuthority}:profile` });
    const workers = new WorkflowWorkerService(profiles, new PostgresWorkflowWorkerRepository(storage));
    const registration = await workers.register({ workerInstance: workerId, profileReferences: [{ profileId: PROFILE_ID, declarationVersion: 1 }], grantedCapabilityIds: ['cap.requirement.read', 'cap.requirement.propose'], safeMetadata: { runnerVersion: 'b0016', hostClass: 'requirement-author' }, sourceAuthority, sourceIdempotencyKey: `${sourceAuthority}:worker`, expiresInMs: 60_000 });
    const attempts = new PostgresWorkflowAttemptRepository(storage);
    const control = new WorkflowRunnerControlService(
      built.context.workflowReconciliation,
      new WorkflowLeaseService(attempts, built.context.workflowReadiness),
      new WorkflowContextService(new WorkflowContextProviderRegistry(registry), new RecordServiceWorkflowTargetRecordReader(built.context.records, built.context.relationships), new PostgresWorkflowContextBundleRepository(storage, attempts)),
      new WorkflowWaitService(new PostgresWorkflowWaitRepository(storage)),
      built.context.workflowCandidates,
      workers,
    );
    const definitions = sdlcAgentToolDefinitions.filter((tool) => tool.profileId === PROFILE_ID);
    validateAgentToolDefinitions(definitions, SOURCE, new Set([`${PROFILE_ID}:1`]));
    const target = await built.context.workflowTargets.register({ providerId: SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_ID, target: refs.work, sourceIdempotencyKey: `${sourceAuthority}:target` });
    const reconciliation = await control.reconcileOnce({ maxTargets: 1, batchKey: `${sourceAuthority}:reconcile`, targetRefs: [refs.work] });
    const admissionItem = reconciliation.items[0];
    trace({ event: 'p9_requirement_author_target_admission', outcome: admissionItem?.outcome, status: admissionItem?.status, reasonCodes: admissionItem?.reasonCodes ?? [] });
    const pull = new PullWorker(control, new WorkflowAttemptManifestService(), async (claim) => {
      const context = await control.compileContext({ capability: claim.capability });
      const active = await workers.getActive(workerId);
      return { registrationDigest: active.registrationDigest, profileId: PROFILE_ID, profileDeclarationVersion: 1, grantDigest: active.grantDigest, context: { status: context.status, bundle: context.bundle, redactions: context.redactions.map((item) => item.reasonCode), omissions: context.omissions.map((item) => item.reasonCode) }, tools: projectSelectedWorkflowToolManifestEntries(definitions, new Set(definition.allowedToolOperationIds)) };
    });
    const manifest = await pull.claimOne({ workerInstance: workerId, registrationGeneration: registration.registration.registrationGeneration, sourceIdempotencyKey: `${sourceAuthority}:claim` });
    if (!manifest) throw new Error(`P9_REQUIREMENT_AUTHOR_TARGET_NOT_CLAIMED:${admissionItem?.outcome ?? 'unknown'}:${(admissionItem?.reasonCodes ?? []).join(',') || 'none'}`);
    const context = await control.compileContext({ capability: manifest.hostCapability });
    const runtime = await new WorkflowAgentRuntimeService(profiles).resolve({ profileId: PROFILE_ID, declarationVersion: 1, roleId: ROLE_ID, ...(apiKey !== undefined ? { apiKey } : {}) });
    const resolvedRuntime = { ...runtime, agentSettings: { ...runtime.agentSettings, modelChain: [{ ...runtime.agentSettings.modelChain[0], provider: providerId, model: modelId }] } };
    adapter = new ClineAdapter(control, sdkFactory ?? fakeSdkFactory({ affectedRef: cloneQualifiedRecordVersionRef(refs.requirement) }), Date.now, setInterval, clearInterval, trace, setTimeout, clearTimeout, conversationLogger);
    const hostCalls = [];
    let proposalReceipt;
    const allowedAffectedRefs = Object.freeze([cloneQualifiedRecordVersionRef(refs.requirement)]);
    const proposalContext = (sessionId = manifest.sessionRequestId) => ({
      attemptId: manifest.attemptId,
      sessionId,
      profileId: PROFILE_ID,
      profileDeclarationVersion: 1,
      contextDigest: manifest.context.inputDigest,
      targetRef: `${namespace}:${refs.work.logicalId}@${refs.work.recordId}`,
      allowedAffectedRefs,
    });
    const handleRequirementProposal = (input, sessionId) => {
      proposalReceipt = submitRequirementAuthorProposal(input, proposalContext(sessionId));
      return proposalReceipt;
    };
    const handleHostTool = (operationId, input, sessionId) => {
      if (operationId === 'sdlc.requirement-author.read-bounded-context@1') return {
        commonNamespace: namespace,
        referenceFormat: '{ namespace, logicalId, recordId, version }',
        productRef: cloneQualifiedRecordVersionRef(refs.product),
        repositoryRef: cloneQualifiedRecordVersionRef(refs.repository),
        requirementRefs: [cloneQualifiedRecordVersionRef(refs.requirement)],
        issueRefs: [],
        allowedAffectedRefs,
        productSummary: 'Bounded product context.',
        requirementSummaries: ['Bounded requirement context.'],
        issueSummaries: [],
        authority: 'host-bounded-read',
      };
      if (operationId === 'sdlc.requirement-author.propose@1') return handleRequirementProposal(input, sessionId);
      throw new Error('P9_REQUIREMENT_AUTHOR_TOOL_NOT_ADMITTED');
    };
    const host = {
      listTools: () => manifest.tools.map((tool) => tool.operationId),
      callTool: async (operationId, input) => { hostCalls.push(operationId); return handleHostTool(operationId, input, manifest.sessionRequestId); },
      callToolWithContext: async (operationId, input, context) => { hostCalls.push(operationId); return handleHostTool(operationId, input, context.sessionId); },
    };
    return {
      namespace, refs, storage, built, profiles, workers, control, manifest, context, runtime: resolvedRuntime, adapter, host, hostCalls,
      target, reconciliation, profileId: PROFILE_ID, roleId: ROLE_ID,
      get proposalReceipt() { return proposalReceipt; },
      validateProposal(proposal, sessionId = manifest.sessionRequestId) { return validateRequirementAuthorProposal(proposal, proposalContext(sessionId)); },
      async authorityNegatives() {
        const expectedError = async (operation) => { try { await operation(); return { unexpectedSuccess: true }; } catch (error) { return { code: error?.code, reasonCode: error?.reasonCode, message: String(error?.message ?? error) }; } };
        const staleLease = await expectedError(() => control.heartbeat({ capability: { ...manifest.hostCapability, claimToken: 'stale-token' }, sourceIdempotencyKey: `${sourceAuthority}:stale-negative`, leaseDurationMs: 60_000 }));
      const foreignSession = await expectedError(() => adapter.callTool(manifest, host, 'sdlc.requirement-author.read-bounded-context@1', { productRef: { namespace, logicalId: 'foreign-product', recordId: 'foreign-product-v1', version: 1 }, requirementRefs: [{ namespace, logicalId: 'foreign-requirement', recordId: 'foreign-requirement-v1', version: 1 }], issueRefs: [] }, 'foreign-session'));
        const expiredAdapter = new ClineAdapter(control, { create: async () => { throw new Error('P9_EXPIRED_MANIFEST_MUST_NOT_CREATE_SESSION'); } });
        const expiredManifest = { ...manifest, expiresAt: new Date(Date.now() - 1).toISOString(), hostCapability: { ...manifest.hostCapability, expiresAt: new Date(Date.now() - 1).toISOString() } };
        const expiredSession = await expectedError(() => expiredAdapter.run(expiredManifest, resolvedRuntime, context.rendered, host, 60_000));
        const authorityValues = [...sdlcWorkflowProfileDefinitions.filter((definition) => definition.profileId === PROFILE_ID).map((definition) => definition.deniedAuthority), ...definitions.map((definition) => definition.deniedAuthority)];
        const authorityMatrix = authorityValues.every((value) => value && Object.values(value).every((entry) => entry === false));
        const protectedRows = await storage.query("SELECT logical_id FROM logical_records WHERE namespace = $1 AND logical_type IN ('requirement-finalization', 'evidence', 'execution-result', 'review')", [namespace]);
        return { authorityMatrix, staleLease, foreignSession, expiredSession, protectedRows, proposalAuthority: proposalReceipt?.authority };
      },
      async run(prompt = context.rendered) { return adapter.run(manifest, resolvedRuntime, prompt, host, 60_000); },
      async teardown() { if (disposed) return undefined; disposed = true; await control.release({ capability: manifest.hostCapability, sourceIdempotencyKey: `${sourceAuthority}:release` }).catch(() => undefined); const absence = await cleanupFixture(storage, built, namespace, sourceAuthority, workerId); await built.close().catch(() => undefined); return absence; },
    };
  } catch (error) {
    if (built) await cleanupFixture(storage, built, namespace, sourceAuthority, workerId).catch(() => undefined);
    await built?.close().catch(() => undefined);
    if (!built) await storage.close().catch(() => undefined);
    throw error;
  }
}

function exact(namespace, logicalId) { return { namespace, logicalId, recordId: `${logicalId}-v1`, version: 1 }; }
function digest(value) { return `sha256:${'a'.repeat(64)}`; }
function boundary(repository) { return { intendedUsers: [{ id: 'operator', description: 'One product operator.' }], desiredOutcome: { statement: 'Plan a product.', observableResult: 'The bounded plan is inspectable.' }, v1Inclusions: [{ id: 'planning', description: 'Create a bounded plan.' }], explicitExclusions: [{ id: 'deployment', description: 'Deployment is outside this target.' }], authority: { kind: 'human', id: 'product-owner' }, repositoryDisposition: { state: 'bound', repository, branch: 'main' } }; }
function extension(repository, product, requirement) { return { product, repository, branch: 'main', requirements: [requirement], currentInputs: { productRef: product, product: true, requirements: [requirement] }, requirementsReady: { status: 'ready', gate: 'requirements-ready', inputDigest: digest('readiness'), authoritative: false, persistent: false, repoLess: true, repositoryBinding: false, workflowEligible: false, executionAuthorized: false, citations: { product, requirements: [requirement], planningIssues: [] }, blockers: [] }, executionRequirement: { requirementVersion: '1.0.0', requirementDigest: digest('requirement'), profileId: PROFILE_ID, profileDeclarationVersion: 1, requiredCapabilityIds: ['cap.requirement.read', 'cap.requirement.propose'] } }; }
function record(ref, logicalType, payload) { return { namespace: ref.namespace, logicalType, recordKind: 'internal', logicalId: ref.logicalId, title: `B0016 ${logicalType}`, payload }; }
async function seedFixture(context, refs) {
  const repository = await context.records.create(record(refs.repository, 'repository', { canonicalUrl: 'https://example.invalid/b0016.git', objectFormat: 'sha1', defaultBranch: 'main', provider: 'fixture' })); Object.assign(refs.repository, { recordId: repository.recordId, version: repository.version });
  const product = await context.records.create(record(refs.product, 'product', { kind: 'digital', status: 'active', productBoundary: boundary(refs.repository) })); Object.assign(refs.product, { recordId: product.recordId, version: product.version });
  const requirement = await context.records.create(record(refs.requirement, 'requirement', { kind: 'functional', status: 'approved', acceptanceCriteria: [{ id: 'AC-B0016', statement: 'The bounded requirement context is inspectable.' }] })); Object.assign(refs.requirement, { recordId: requirement.recordId, version: requirement.version });
  const work = await context.records.create(record(refs.work, 'work-item', { kind: 'task', status: 'open', extensions: { 'sdlc.repository-bound-planning': extension(refs.repository, refs.product, refs.requirement) } })); Object.assign(refs.work, { recordId: work.recordId, version: work.version });
}
async function cleanupFixture(storage, built, namespace, sourceAuthority, workerId) {
  await storage.execute('DELETE FROM workflow_context_bundles WHERE attempt_id IN (SELECT attempt_id FROM workflow_attempts WHERE target_namespace = $1)', [namespace]).catch(() => undefined);
  await storage.execute('DELETE FROM workflow_attempt_operations WHERE attempt_id IN (SELECT attempt_id FROM workflow_attempts WHERE target_namespace = $1)', [namespace]).catch(() => undefined);
  await storage.execute('DELETE FROM workflow_leases WHERE attempt_id IN (SELECT attempt_id FROM workflow_attempts WHERE target_namespace = $1)', [namespace]).catch(() => undefined);
  await storage.execute('DELETE FROM workflow_attempts WHERE target_namespace = $1', [namespace]).catch(() => undefined);
  await storage.execute('DELETE FROM workflow_queue WHERE target_namespace = $1', [namespace]).catch(() => undefined);
  await storage.execute('DELETE FROM workflow_readiness_projections WHERE target_namespace = $1', [namespace]).catch(() => undefined);
  await storage.execute('DELETE FROM workflow_target_registrations WHERE target_namespace = $1', [namespace]).catch(() => undefined);
  await storage.execute('DELETE FROM workflow_worker_registrations WHERE worker_instance = $1', [workerId]).catch(() => undefined);
  await storage.execute('DELETE FROM workflow_profile_declarations WHERE source_authority = $1', [sourceAuthority]).catch(() => undefined);
  await built.context.namespaces.delete(namespace, true).catch(() => undefined);
  const output = {
    namespaces: await storage.query('SELECT name FROM namespaces WHERE name = $1', [namespace]),
    records: await storage.query('SELECT logical_id FROM logical_records WHERE namespace = $1', [namespace]),
    targets: await storage.query('SELECT target_logical_id FROM workflow_target_registrations WHERE target_namespace = $1', [namespace]),
    queue: await storage.query('SELECT target_logical_id FROM workflow_queue WHERE target_namespace = $1', [namespace]),
    attempts: await storage.query('SELECT attempt_id FROM workflow_attempts WHERE target_namespace = $1', [namespace]),
    bundles: await storage.query('SELECT attempt_id FROM workflow_context_bundles WHERE target_namespace = $1', [namespace]),
    workers: await storage.query('SELECT worker_instance FROM workflow_worker_registrations WHERE worker_instance = $1', [workerId]),
    profiles: await storage.query('SELECT profile_id FROM workflow_profile_declarations WHERE source_authority = $1', [sourceAuthority]),
  };
  return { absent: Object.values(output).every((rows) => rows.length === 0), output };
}
function fakeSdkFactory({ affectedRef }) {
  return { create: async () => {
    const session = {
      sessionId: `fake-session-${randomUUID()}`,
      start: async ({ config }) => {
        const proposalTool = config.extraTools.find((tool) => tool.name.includes('requirement-author_propose')) ?? config.extraTools[1];
        if (proposalTool) await proposalTool.execute({ proposalKind: 'requirement', statement: 'Bounded proposal.', rationale: 'The host-selected context supports one bounded proposal.', affectedRefs: [affectedRef] }, { sessionId: session.sessionId });
        return { finishReason: 'completed' };
      },
      abort: async () => undefined,
      stop: async () => undefined,
      dispose: async () => undefined,
    };
    return session;
  } };
}