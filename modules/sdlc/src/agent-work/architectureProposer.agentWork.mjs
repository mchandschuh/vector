import { createHash } from 'node:crypto';
import { SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_ID, SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_VERSION, getRepositoryBoundPlanningExtension, sdlcRepositoryBoundPlanningWorkflowTargetProvider } from '../RepositoryBoundPlanningWorkflowTargetProvider.mjs';
import { sdlcRepositoryBoundPlanningWorkflowReadinessProvider } from '../RepositoryBoundPlanningWorkflowReadinessProvider.mjs';
import { architectureProposalResultSchema, submitArchitectureProposal } from '../ArchitectureProposalService.mjs';

export const ARCHITECTURE_PROPOSER_DEFINITION_ID = 'sdlc.architecture-proposer';
export const ARCHITECTURE_PROPOSER_DEFINITION_VERSION = '1.0.0';
export const ARCHITECTURE_PROPOSER_PROFILE_ID = 'sdlc.architecture-proposer@1';
export const ARCHITECTURE_PROPOSER_TOOL_IDS = Object.freeze(['sdlc.architecture-proposer.read-bounded-context@1', 'sdlc.architecture-proposer.propose@1']);
export const ARCHITECTURE_PROPOSER_PROVIDER_ID = 'sdlc.architecture-proposal';
export const ARCHITECTURE_PROPOSER_PROVIDER_VERSION = '1.0.0';

const exact = (value) => value && typeof value === 'object' && !Array.isArray(value) && typeof value.namespace === 'string' && typeof value.logicalId === 'string' && typeof value.recordId === 'string' && Number.isInteger(value.version) && value.version > 0;
const digest = (value) => `sha256:${createHash('sha256').update(canonical(value)).digest('hex')}`;
const local = (componentId, implementation) => Object.freeze({ componentId, implementation });

export const architectureProposerAgentWork = Object.freeze({
  definition: {
    definitionId: ARCHITECTURE_PROPOSER_DEFINITION_ID,
    definitionVersion: ARCHITECTURE_PROPOSER_DEFINITION_VERSION,
    profile: { profileId: ARCHITECTURE_PROPOSER_PROFILE_ID, declarationVersion: 1 },
    modelSelection: { mode: 'profile-primary', modelIndex: 0 },
    triggers: { recordEvents: ['record-created', 'record-version-created'], logicalTypes: ['work-item', 'decision', 'requirement', 'planning-issue'], relationshipEvents: ['relationship-created', 'relationship-retired'], predicates: ['references', 'constrains', 'supports'] },
    targets: { logicalTypes: ['work-item'], requireExactVersion: true, maxTargetsPerSourceChange: 1 },
    graphAccess: { exactLogicalTypes: ['work-item', 'decision', 'requirement', 'planning-issue'], incomingPredicates: ['references', 'constrains', 'supports'], outgoingPredicates: ['references', 'constrains', 'supports'], currentQueryLogicalTypes: ['requirement', 'planning-issue', 'decision'], maxTraversalDepth: 1 },
    bounds: { maxBatchSize: 20, maxOutcomesPerBatch: 20, maxTargetsPerSourceChange: 1, maxRecordReads: 32, maxRelationshipReads: 32, maxContextRefs: 40, maxContextBytes: 32000, maxRenderedPromptBytes: 32000, maxToolCount: 2 },
    toolOperationIds: ARCHITECTURE_PROPOSER_TOOL_IDS,
    workspace: { mode: 'none', networkPolicy: 'none' },
    freshness: { mode: 'current-target-required', recheckAt: ['queue-admission', 'claim', 'context', 'materialization'] },
    scheduling: { priorityClass: 'normal' },
    output: { outputContractId: 'sdlc.architecture-proposal.v1', resultSchema: architectureProposalResultSchema, allowedOutcomeKinds: ['proposal', 'blocked'], materializationMode: 'final-output-only' },
  },
  workflow: { providerId: ARCHITECTURE_PROPOSER_PROVIDER_ID, providerVersion: ARCHITECTURE_PROPOSER_PROVIDER_VERSION, targetProvider: { kind: 'existing-provider' }, readinessProvider: { kind: 'existing-provider' } },
  context: local('sdlc.architecture-proposer.context.v1', async ({ target, records, workflow }) => compileContext(target, records, workflow)),
  systemPrompt: local('sdlc.architecture-proposer.system-prompt.v1', async (context) => `Compare bounded architecture alternatives using only exact current context. Do not select, finalize, approve, accept risk, evaluate readiness, create evidence, dispatch, execute, or mutate a repository. Context digest: ${context.inputDigest}.`),
  prompt: local('sdlc.architecture-proposer.prompt.v1', async (context) => `Produce one bounded architecture proposal with alternatives, trade-offs, assumptions, and required spikes. Cite only ${context.inputRefs.length} exact inputs; preserve unresolved uncertainty.`),
  validate: local('sdlc.architecture-proposer.validate.v1', async ({ input, hostContext }) => submitArchitectureProposal(input, hostContext)),
});

export const architectureProposerCompatibility = Object.freeze({ definitionId: ARCHITECTURE_PROPOSER_DEFINITION_ID, definitionVersion: ARCHITECTURE_PROPOSER_DEFINITION_VERSION, profileId: ARCHITECTURE_PROPOSER_PROFILE_ID, toolOperationIds: ARCHITECTURE_PROPOSER_TOOL_IDS, providerId: ARCHITECTURE_PROPOSER_PROVIDER_ID, providerVersion: ARCHITECTURE_PROPOSER_PROVIDER_VERSION, outputContractId: 'sdlc.architecture-proposal.v1' });

export const architectureProposerTargetProvider = Object.freeze({ providerId: ARCHITECTURE_PROPOSER_PROVIDER_ID, version: ARCHITECTURE_PROPOSER_PROVIDER_VERSION, resolveTarget });
export const architectureProposerReadinessProvider = Object.freeze({ providerId: ARCHITECTURE_PROPOSER_PROVIDER_ID, version: ARCHITECTURE_PROPOSER_PROVIDER_VERSION, evaluateReadiness, findDirtyTargets });

async function resolveTarget(record) {
  const target = await sdlcRepositoryBoundPlanningWorkflowTargetProvider.resolveTarget(record);
  if (!target) return null;
  return Object.freeze({ ...target, providerId: ARCHITECTURE_PROPOSER_PROVIDER_ID, providerVersion: ARCHITECTURE_PROPOSER_PROVIDER_VERSION, executionRequirement: Object.freeze({ ...target.executionRequirement, profileId: ARCHITECTURE_PROPOSER_PROFILE_ID, profileDeclarationVersion: 1, requiredCapabilityIds: Object.freeze(['cap.architecture.read', 'cap.architecture.propose']), providerId: ARCHITECTURE_PROPOSER_PROVIDER_ID, providerVersion: ARCHITECTURE_PROPOSER_PROVIDER_VERSION }) });
}

async function evaluateReadiness(target, records) {
  const baseTarget = Object.freeze({ ...target, providerId: SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_ID, providerVersion: SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_VERSION, executionRequirement: Object.freeze({ ...target.executionRequirement, providerId: SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_ID, providerVersion: SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_VERSION }) });
  const decision = await sdlcRepositoryBoundPlanningWorkflowReadinessProvider.evaluateReadiness(baseTarget, records);
  return Object.freeze({ ...decision, target, policy: Object.freeze({ id: ARCHITECTURE_PROPOSER_PROVIDER_ID, version: ARCHITECTURE_PROPOSER_PROVIDER_VERSION }), evaluator: Object.freeze({ id: ARCHITECTURE_PROPOSER_PROVIDER_ID, version: ARCHITECTURE_PROPOSER_PROVIDER_VERSION }), executionRequirement: target.executionRequirement });
}

async function findDirtyTargets(notification) { return sdlcRepositoryBoundPlanningWorkflowReadinessProvider.findDirtyTargets(notification); }

async function compileContext(target, records, workflow) {
  const work = await records.getExact(target.target);
  const input = getRepositoryBoundPlanningExtension(work?.payload);
  const architecture = work?.payload?.extensions?.['sdlc.architecture-proposal'];
  if (!work || work.logicalType !== 'work-item' || !input || !architecture || !exact(input.repository) || !Array.isArray(architecture.driverRefs) || architecture.driverRefs.length === 0 || !architecture.driverRefs.every(exact) || !Array.isArray(architecture.requirementRefs) || !architecture.requirementRefs.every(exact) || !Array.isArray(architecture.riskRefs) || !architecture.riskRefs.every(exact)) return { status: 'unverifiable', reasonCode: 'ARCHITECTURE_CONTEXT_INVALID', inputRefs: [] };
  const refs = [target.target, input.repository, ...architecture.driverRefs, ...architecture.requirementRefs, ...architecture.riskRefs];
  const resolved = await Promise.all(refs.map((ref) => records.getExact(ref)));
  if (resolved.some((record) => !record)) return { status: 'unverifiable', reasonCode: 'ARCHITECTURE_CONTEXT_UNRESOLVABLE', inputRefs: refs };
  const inputRefs = Object.freeze(refs.map((ref) => ({ ...ref })));
  const inputDigest = digest({ target: target.target, repository: input.repository, branch: input.branch, refs: inputRefs });
  return Object.freeze({ status: 'ready', inputRefs, inputDigest, selectionSequence: BigInt(String(workflow.selectionWatermark).split(':').at(-1) || '0'), facts: Object.freeze({ repository: input.repository, branch: input.branch, driverRefs: architecture.driverRefs, requirementRefs: architecture.requirementRefs, riskRefs: architecture.riskRefs, sourceDigest: architecture.sourceDigest ?? inputDigest }) });
}

function canonical(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(',')}}`; }