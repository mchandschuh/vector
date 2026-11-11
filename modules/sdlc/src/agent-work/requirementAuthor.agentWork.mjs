import { createHash } from 'node:crypto';
import { sdlcRepositoryBoundPlanningWorkflowTargetProvider, SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_ID, SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_VERSION } from '../RepositoryBoundPlanningWorkflowTargetProvider.mjs';
import { sdlcRepositoryBoundPlanningWorkflowReadinessProvider } from '../RepositoryBoundPlanningWorkflowReadinessProvider.mjs';
import { sdlcRepositoryBoundPlanningWorkflowContextProvider } from '../RepositoryBoundPlanningWorkflowContextProvider.mjs';

export const REQUIREMENT_AUTHOR_DEFINITION_ID = 'sdlc.requirement-author';
export const REQUIREMENT_AUTHOR_DEFINITION_VERSION = '1.0.0';
export const REQUIREMENT_AUTHOR_PROFILE_ID = 'sdlc.requirement-author@1';
export const REQUIREMENT_AUTHOR_TOOL_IDS = Object.freeze(['sdlc.requirement-author.read-bounded-context@1', 'sdlc.requirement-author.propose@1']);

const digest = (value) => `sha256:${createHash('sha256').update(canonical(value)).digest('hex')}`;
const local = (componentId, implementation) => Object.freeze({ componentId, implementation });
const resultSchema = Object.freeze({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'SDLC requirement-author AgentWork output',
  description: 'Closed bounded proposal/question result; deterministic services and humans retain final authority.',
  type: 'object', additionalProperties: false,
  properties: {
    outputContractId: { const: 'sdlc.requirement-proposal.v1', description: 'Exact output contract identity bound to the requirement-author role.' },
    outcomeKind: { enum: ['proposal', 'question', 'blocked'], description: 'Bounded semantic outcome; question requires human authority.' },
    definitionId: { const: REQUIREMENT_AUTHOR_DEFINITION_ID, description: 'Exact AgentWork definition identity.' },
    definitionVersion: { const: REQUIREMENT_AUTHOR_DEFINITION_VERSION, description: 'Exact AgentWork definition version.' },
    descriptorDigest: { type: 'string', pattern: '^sha256:[0-9a-f]{64}$', description: 'Exact admitted descriptor digest.' },
    inputRefs: { type: 'array', description: 'Exact bounded context references used by the result.', items: { type: 'object', additionalProperties: false, required: ['namespace', 'logicalId', 'recordId', 'version'], properties: { namespace: { type: 'string', description: 'Exact namespace.' }, logicalId: { type: 'string', description: 'Exact logical identity.' }, recordId: { type: 'string', description: 'Exact immutable record identity.' }, version: { type: 'integer', minimum: 1, description: 'Exact record version.' } } } },
    inputDigest: { type: 'string', pattern: '^sha256:[0-9a-f]{64}$', description: 'Digest of the exact bounded context.' },
    result: { type: 'object', description: 'Bounded proposal/question payload owned by the trusted host.', additionalProperties: true },
  }, required: ['outputContractId', 'outcomeKind', 'definitionId', 'definitionVersion', 'descriptorDigest', 'inputRefs', 'inputDigest', 'result'],
});

export const requirementAuthorAgentWork = Object.freeze({
  definition: {
    definitionId: REQUIREMENT_AUTHOR_DEFINITION_ID,
    definitionVersion: REQUIREMENT_AUTHOR_DEFINITION_VERSION,
    profile: { profileId: REQUIREMENT_AUTHOR_PROFILE_ID, declarationVersion: 1 },
    modelSelection: { mode: 'profile-primary', modelIndex: 0 },
    triggers: { recordEvents: ['record-created', 'record-version-created'], logicalTypes: ['product-intention', 'product-boundary', 'planning-issue', 'clarification-request'], relationshipEvents: ['relationship-created', 'relationship-retired'], predicates: ['contains', 'clarifies', 'constrains'] },
    targets: { logicalTypes: ['work-item'], requireExactVersion: true, maxTargetsPerSourceChange: 1 },
    graphAccess: { exactLogicalTypes: ['work-item', 'product-intention', 'product-boundary', 'planning-issue', 'clarification-request'], incomingPredicates: ['contains', 'clarifies', 'constrains'], outgoingPredicates: ['contains', 'clarifies', 'constrains'], currentQueryLogicalTypes: ['requirement'], maxTraversalDepth: 1 },
    bounds: { maxBatchSize: 50, maxOutcomesPerBatch: 50, maxTargetsPerSourceChange: 1, maxRecordReads: 32, maxRelationshipReads: 32, maxContextRefs: 32, maxContextBytes: 24000, maxRenderedPromptBytes: 32000, maxToolCount: 1 },
    toolOperationIds: REQUIREMENT_AUTHOR_TOOL_IDS,
    workspace: { mode: 'none', networkPolicy: 'none' },
    freshness: { mode: 'current-target-required', recheckAt: ['queue-admission', 'claim', 'context', 'materialization'] },
    scheduling: { priorityClass: 'normal' },
    output: { outputContractId: 'sdlc.requirement-proposal.v1', resultSchema, allowedOutcomeKinds: ['proposal', 'question', 'blocked'], materializationMode: 'final-output-only' },
    questionRoute: { routeId: 'sdlc.requirement-author.human-question.v1', materializerId: 'sdlc.requirement-author.question-materializer.v1', outputSchema: resultSchema, resumePolicy: 'journal-reevaluate', requiresHumanAuthority: true },
  },
  workflow: { providerId: SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_ID, providerVersion: SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_VERSION, targetProvider: { kind: 'existing-provider' }, readinessProvider: { kind: 'existing-provider' } },
  context: local('sdlc.requirement-author.context.v1', async ({ workflow }) => ({ status: 'ready', inputRefs: workflow.inputRefs, inputDigest: workflow.inputDigest, selectionSequence: BigInt(workflow.selectionWatermark.length), facts: Object.freeze({ compiler: workflow.compiler.id, omissionCount: workflow.omissions.length, redactionCount: workflow.redactions.length }) })),
  systemPrompt: local('sdlc.requirement-author.system-prompt.v1', async (context) => `Use only the bounded requirement context. Outcome authority is deterministic and human-controlled. Context digest: ${context.inputDigest}.`),
  prompt: local('sdlc.requirement-author.prompt.v1', async (context) => `Propose one bounded requirement-discovery result for ${context.target.target.logicalId}; cite only ${context.inputRefs.length} exact inputs.`),
  materialize: local('sdlc.requirement-author.question-materializer.v1', async () => ({ status: 'deferred-to-core-route' })),
  questionRoute: local('sdlc.requirement-author.question-route.v1', async () => ({ status: 'deferred-to-core-route' })),
});

export const requirementAuthorCompatibility = Object.freeze({ definitionId: REQUIREMENT_AUTHOR_DEFINITION_ID, definitionVersion: REQUIREMENT_AUTHOR_DEFINITION_VERSION, profileId: REQUIREMENT_AUTHOR_PROFILE_ID, toolOperationIds: REQUIREMENT_AUTHOR_TOOL_IDS, providerId: SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_ID, providerVersion: SDLC_REPOSITORY_BOUND_PLANNING_PROVIDER_VERSION, outputContractId: 'sdlc.requirement-proposal.v1' });

function canonical(value) { if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return JSON.stringify(value); if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`; return `{${Object.entries(value).filter(([, child]) => child !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(',')}}`; }