import { createHash } from 'node:crypto';

/** Synthetic non-SDLC AgentWork contribution used by the P9-45 admission audit. */
const digest = `sha256:${'a'.repeat(64)}`;
const providerId = 'synthetic.agent-work';
const providerVersion = '1.0.0';
const ref = { namespace: 'synthetic', logicalId: 'work', recordId: 'work-v1', version: 1 };
const targetProvider = {
  async resolveTarget(record) {
    if (record.logicalType !== 'synthetic-work') return null;
    return { providerId, providerVersion, target: record.ref, versionDigest: digest, repositoryScope: { repository: record.ref, branch: 'main' } };
  },
};
const readinessProvider = {
  async evaluateReadiness(target) {
    return { target, outcome: 'blocked', inputDigest: digest, policy: { id: 'synthetic', version: '1' }, evaluator: { id: 'synthetic', version: '1' }, reasons: [] };
  },
  async findDirtyTargets() { return [ref]; },
};
const profileAuthority = { canAnswerHumanQuestion: false, canApprove: false, canAccept: false, canExecute: false, canDispatch: false, canMutateWorkflow: false, canAccessStorage: false };
const profilePolicy = { predecessorLogicalTypes: ['synthetic-work'], successorLogicalTypes: ['synthetic-work'], requiredExactReferences: ['target'], dispositions: ['re-evaluate-readiness'], humanAnswerRequired: true, silentRetargetAllowed: false };
const profileData = { profileId: 'synthetic.profile', declarationVersion: 1, moduleId: 'synthetic-agent-work', moduleVersion: '1.0.0', roleId: 'synthetic-agent-work', capabilityIds: ['synthetic.read'], allowedToolOperationIds: [], agentSettings: { systemPrompt: 'Use only bounded synthetic context.', modelChain: [{ provider: 'synthetic', model: 'fixture' }] }, runnerConstraints: { maxOutputBytes: 1024 }, filesystemPosture: 'none', networkPosture: 'none', outputContractId: 'synthetic.output', deniedAuthority: profileAuthority, successorPackagePolicy: profilePolicy };
const canonical = (value) => value === null || ['string', 'number', 'boolean'].includes(typeof value) ? JSON.stringify(value) : Array.isArray(value) ? `[${value.map(canonical).join(',')}]` : `{${Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(',')}}`;
const profile = { ...profileData, descriptorDigest: `sha256:${createHash('sha256').update(canonical(profileData)).digest('hex')}` };

export const contribution = {
  definition: {
    definitionId: 'synthetic.agent-work-definition', definitionVersion: '1.0.0',
    profile: { profileId: 'synthetic.profile', declarationVersion: 1 }, modelSelection: { mode: 'profile-primary', modelIndex: 0 },
    triggers: { recordEvents: ['record-created'], logicalTypes: ['synthetic-work'], relationshipEvents: [], predicates: [] },
    targets: { logicalTypes: ['synthetic-work'], requireExactVersion: true, maxTargetsPerSourceChange: 1 },
    graphAccess: { exactLogicalTypes: ['synthetic-work'], incomingPredicates: [], outgoingPredicates: [], currentQueryLogicalTypes: [], maxTraversalDepth: 0 },
    bounds: { maxBatchSize: 1, maxOutcomesPerBatch: 1, maxTargetsPerSourceChange: 1, maxRecordReads: 1, maxRelationshipReads: 1, maxContextRefs: 1, maxContextBytes: 1024, maxRenderedPromptBytes: 1024, maxToolCount: 0 },
    toolOperationIds: [], workspace: { mode: 'none', networkPolicy: 'none' }, freshness: { mode: 'historical-exact-version', recheckAt: ['claim'] },
    scheduling: { priorityClass: 'background' }, output: { outputContractId: 'synthetic.output', resultSchema: { type: 'object' }, allowedOutcomeKinds: ['blocked'], materializationMode: 'final-output-only' },
  },
  workflow: { providerId, providerVersion, targetProvider: { kind: 'definition-local', component: { componentId: 'synthetic-agent-work.target.v1', implementation: targetProvider } }, readinessProvider: { kind: 'definition-local', component: { componentId: 'synthetic-agent-work.readiness.v1', implementation: readinessProvider } } },
  context: { componentId: 'synthetic-agent-work.context.v1', implementation: async () => ({}) },
  systemPrompt: { componentId: 'synthetic-agent-work.system-prompt.v1', implementation: async () => 'bounded' },
  prompt: { componentId: 'synthetic-agent-work.prompt.v1', implementation: async () => 'bounded' },
};

export const vdbDomainModule = Object.freeze({ apiVersion: 1, id: 'synthetic-agent-work', version: '1.0.0', describe: 'Synthetic AgentWork admission fixture.', commands: [], schemas: [], relationshipDefinitions: [], workflowProfileDefinitions: [profile], agentWorkDefinitions: [contribution] });