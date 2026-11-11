import { describe, expect, it, vi } from 'vitest';
import type { AgentWorkDefinitionDescriptor, AgentWorkModuleReleaseBinding } from '../../../src/core/agentWork/index.js';
import { AgentWorkActivationConflictError, AgentWorkActivationError, AgentWorkActivationService, AgentWorkActivationUnavailableError, PostgresAgentWorkActivationRepository, PostgresAgentWorkReleaseResolver } from '../../../src/core/agentWork/index.js';
import type { StorageProviderTx } from '../../../src/core/contracts/StorageProvider.js';

const release: AgentWorkModuleReleaseBinding = { moduleId: 'synthetic-agent-work', moduleVersion: '1.0.0', sourceIntegrity: `sha256:${'a'.repeat(64)}`, releaseAvailability: 'resident-until-drained' };
const descriptor = { definitionApiVersion: 7, definitionId: 'synthetic.agent-work-definition', definitionVersion: '1.0.0', moduleRelease: release, descriptorDigest: `sha256:${'b'.repeat(64)}`, workflow: { providerId: 'synthetic.agent-work', providerVersion: '1.0.0', targetProvider: { kind: 'existing-provider' }, readinessProvider: { kind: 'existing-provider' } }, profile: { profileId: 'synthetic.profile', declarationVersion: 1 }, modelSelection: { mode: 'profile-primary', modelIndex: 0 }, triggers: { recordEvents: [], logicalTypes: [], relationshipEvents: [], predicates: [] }, targets: { logicalTypes: [], requireExactVersion: true, maxTargetsPerSourceChange: 1 }, graphAccess: { exactLogicalTypes: [], incomingPredicates: [], outgoingPredicates: [], currentQueryLogicalTypes: [], maxTraversalDepth: 0 }, bounds: { maxBatchSize: 1, maxOutcomesPerBatch: 1, maxTargetsPerSourceChange: 1, maxRecordReads: 1, maxRelationshipReads: 1, maxContextRefs: 1, maxContextBytes: 1, maxRenderedPromptBytes: 1, maxToolCount: 0 }, context: { componentId: 'synthetic.context' }, prompts: { systemPromptComponentId: 'synthetic.system', promptComponentId: 'synthetic.prompt' }, toolOperationIds: [], workspace: { mode: 'none', networkPolicy: 'none' }, freshness: { mode: 'historical-exact-version', recheckAt: [] }, scheduling: { priorityClass: 'background' }, output: { outputContractId: 'synthetic.output', resultSchema: {}, allowedOutcomeKinds: ['no-op'], materializationMode: 'final-output-only' }, loopControl: { requireMaterialDiscoveryChangeForSelfReevaluation: true } } as AgentWorkDefinitionDescriptor;

describe('AgentWorkActivationService', () => {
  it('rejects unavailable exact releases and scan-current-shaped bootstrap values', async () => {
    const repository = {} as never;
    const storage = { withTransaction: vi.fn() };
    const service = new AgentWorkActivationService(storage, repository, { getExact: vi.fn().mockResolvedValue(null) }, () => '2026-09-24T00:00:00.000Z');
    await expect(service.activate({ namespace: 'work', descriptor, bootstrapPolicy: { mode: 'from-current-head' } })).rejects.toBeInstanceOf(AgentWorkActivationUnavailableError);
    await expect(service.activate({ namespace: 'work', descriptor, bootstrapPolicy: { mode: 'scan-current' } as never })).rejects.toMatchObject({ reasonCode: 'AGENT_WORK_ACTIVATION_CONTRACT_INVALID' });
  });

  it('captures current head or an exact bounded sequence and rejects a future sequence', async () => {
    const tx: StorageProviderTx = { query: vi.fn().mockResolvedValue([{ sequence: '5' }]), execute: vi.fn() };
    const repository = { activateInTransaction: vi.fn().mockResolvedValue({ activationGeneration: 1 }) };
    const service = new AgentWorkActivationService({ withTransaction: vi.fn(async (work) => work(tx)) }, repository, { getExact: vi.fn().mockResolvedValue(release) }, () => '2026-09-24T00:00:00.000Z');
    await service.activate({ namespace: 'work', descriptor, bootstrapPolicy: { mode: 'from-current-head' } });
    expect(repository.activateInTransaction).toHaveBeenLastCalledWith(tx, expect.objectContaining({ head: 5n }));
    await expect(service.activate({ namespace: 'work', descriptor: { ...descriptor, descriptorDigest: `sha256:${'c'.repeat(64)}` }, bootstrapPolicy: { mode: 'from-sequence', sequence: 6n } })).rejects.toMatchObject({ reasonCode: 'AGENT_WORK_BOOTSTRAP_SEQUENCE_AHEAD_OF_HEAD' });
  });

  it('rejects cursor rewind before reaching the repository', async () => {
    const service = new AgentWorkActivationService({ withTransaction: vi.fn() }, {} as never, {} as never);
    await expect(service.advanceCursor({ namespace: 'work', definitionId: descriptor.definitionId, activationGeneration: 1, expectedCommittedHighWaterMark: 5n, throughSequence: 4n })).rejects.toMatchObject({ reasonCode: 'AGENT_WORK_CURSOR_REWIND' });
  });
});

describe('PostgresAgentWorkActivationRepository', () => {
  it('uses activation-generation and prior high-water CAS', async () => {
    const tx = { query: vi.fn().mockResolvedValueOnce([{ sequence: '8' }]).mockResolvedValueOnce([{ definition_id: descriptor.definitionId, activation_generation: 1, definition_version: descriptor.definitionVersion, descriptor_digest: descriptor.descriptorDigest, module_id: release.moduleId, module_version: release.moduleVersion, source_integrity: release.sourceIntegrity, release_availability: release.releaseAvailability, committed_high_water_mark: '8', state: 'active', updated_at: '2026-09-24T00:00:00.000Z', namespace: 'work' }]), execute: vi.fn() };
    const repository = new PostgresAgentWorkActivationRepository({ withTransaction: vi.fn(async (work) => work(tx)) });
    const cursor = await repository.advanceCursor({ namespace: 'work', definitionId: descriptor.definitionId, activationGeneration: 1, expectedCommittedHighWaterMark: 5n, throughSequence: 8n, now: '2026-09-24T00:00:00.000Z' });
    expect(cursor.committedHighWaterMark).toBe(8n);
    expect(tx.query).toHaveBeenLastCalledWith(expect.stringContaining('committed_high_water_mark = $6'), ['8', '2026-09-24T00:00:00.000Z', 'work', descriptor.definitionId, 1, '5']);
  });

  it('fails closed when CAS returns no row', async () => {
    const tx = { query: vi.fn().mockResolvedValueOnce([{ sequence: '8' }]).mockResolvedValueOnce([]), execute: vi.fn() };
    const repository = new PostgresAgentWorkActivationRepository({ withTransaction: vi.fn(async (work) => work(tx)) });
    await expect(repository.advanceCursor({ namespace: 'work', definitionId: descriptor.definitionId, activationGeneration: 1, expectedCommittedHighWaterMark: 5n, throughSequence: 8n, now: '2026-09-24T00:00:00.000Z' })).rejects.toBeInstanceOf(AgentWorkActivationConflictError);
  });
});

describe('PostgresAgentWorkReleaseResolver', () => {
  it('requires the exact namespace, version, and source integrity', async () => {
    const query = vi.fn().mockResolvedValue([{ module_id: release.moduleId, module_version: release.moduleVersion, source_integrity: release.sourceIntegrity }]);
    const resolver = new PostgresAgentWorkReleaseResolver({ query });
    await expect(resolver.getExact('work', release)).resolves.toEqual(release);
    expect(query).toHaveBeenCalledWith(expect.stringContaining('namespace = $1'), ['work', release.moduleId, release.moduleVersion, release.sourceIntegrity]);
  });
});