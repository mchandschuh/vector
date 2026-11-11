import type { StorageProvider } from '../core/contracts/StorageProvider.js';
import type { ModuleRegistry } from '../core/modules/moduleRegistry.js';
import type { QualifiedRecordVersionRef } from '../core/relationships/references.js';
import { PostgresGraphChangeJournal, type GraphChange, type GraphChangeJournalReader } from '../core/journal/GraphChangeJournal.js';
import {
  AgentWorkActivationService,
  AgentWorkDefinitionAdmission,
  AgentWorkDiscoveryPlanner,
  AgentWorkBatchCoordinator,
  PostgresAgentWorkActivationRepository,
  PostgresAgentWorkReleaseResolver,
  type AgentWorkDiscoveryTargetIntent,
  type AgentWorkDefinitionDescriptor,
  type AgentWorkAdmissionGeneration,
  type AgentWorkTargetDiscoveryHandler,
} from '../core/agentWork/index.js';
import type { WorkflowTargetProvider, WorkflowTargetRecord, WorkflowTargetRecordReader } from '../core/workflow/contracts.js';
import { PostgresWorkflowTargetRegistrationRepository } from '../core/workflow/PostgresWorkflowTargetRegistrationRepository.js';
import { PostgresWorkflowProjectionRepository } from '../core/workflow/PostgresWorkflowProjectionRepository.js';

export interface AgentWorkReadinessCycleResult {
  readonly processedDefinitions: number;
  readonly processedChanges: number;
  readonly queuedTargets: number;
  readonly failedDefinitions: number;
}

export interface AgentWorkReadinessCycleOptions {
  readonly storage: Pick<StorageProvider, 'query' | 'withTransaction'>;
  readonly modules: ModuleRegistry;
  readonly namespace?: string;
  readonly batchSize?: number;
  readonly now?: () => string;
}

class AdmittedProviderRegistry<T extends { readonly providerId: string; readonly version: string }> {
  private readonly providers = new Map<string, T>();
  constructor(providers: readonly T[]) {
    for (const provider of providers) this.providers.set(`${provider.providerId}@${provider.version}`, provider);
  }
  resolve(providerId: string, providerVersion?: string): T {
    const matches = [...this.providers.values()].filter((provider) => provider.providerId === providerId && (providerVersion === undefined || provider.version === providerVersion));
    if (matches.length === 0) throw new Error(`AGENT_WORK_PROVIDER_UNAVAILABLE:${providerId}`);
    if (matches.length !== 1) throw new Error(`AGENT_WORK_PROVIDER_AMBIGUOUS:${providerId}`);
    return matches[0]!;
  }
}

class PostgresAgentWorkRecordReader implements WorkflowTargetRecordReader {
  constructor(private readonly storage: Pick<StorageProvider, 'query'>) {}

  async getExact(ref: QualifiedRecordVersionRef): Promise<WorkflowTargetRecord | null> {
    const rows = await this.storage.query<{ record_id: string; logical_id: string; namespace: string; logical_type: string; title: string | null; payload: Record<string, unknown> | null; metadata: Record<string, unknown> | null }>(
      'SELECT record_id, logical_id, namespace, logical_type, title, payload, metadata FROM record_versions WHERE namespace = $1 AND logical_id = $2 AND record_id = $3 AND version = $4',
      [ref.namespace, ref.logicalId, ref.recordId, ref.version],
    );
    const row = rows[0];
    return row ? Object.freeze({ ref: Object.freeze({ ...ref }), logicalType: row.logical_type, ...(row.title ? { title: row.title } : {}), ...(row.payload ? { payload: Object.freeze(row.payload) } : {}), metadata: Object.freeze(row.metadata ?? {}) }) : null;
  }

  async listIncoming(ref: QualifiedRecordVersionRef): Promise<readonly { readonly predicate: string; readonly ref: QualifiedRecordVersionRef }[]> {
    const rows = await this.storage.query<{ relationship_type: string; namespace: string; logical_id: string; record_id: string; version: number }>(
      'SELECT r.relationship_type, rv.namespace, rv.logical_id, rv.record_id, rv.version FROM relationships r JOIN record_versions rv ON rv.record_id = r.from_ref_id WHERE r.namespace = $1 AND r.to_ref_id = $2 ORDER BY r.relationship_type, rv.logical_id, rv.record_id, rv.version',
      [ref.namespace, ref.recordId],
    );
    return Object.freeze(rows.map((row) => Object.freeze({ predicate: row.relationship_type, ref: Object.freeze({ namespace: row.namespace, logicalId: row.logical_id, recordId: row.record_id, version: row.version }) })));
  }
}

function positiveInteger(value: number | undefined, fallback: number): number {
  return Number.isInteger(value) && value! > 0 ? Math.min(value!, 1000) : fallback;
}

function changeRefs(change: GraphChange): readonly QualifiedRecordVersionRef[] {
  const refs = [
    ...(change.recordRef ? [change.recordRef] : []),
    ...(change.relationship ? [change.relationship.from, change.relationship.to] : []),
  ];
  return [...new Map(refs.map((ref) => [`${ref.namespace}\u0000${ref.logicalId}\u0000${ref.recordId}\u0000${ref.version}`, ref])).values()];
}

function eventMatches(definition: AgentWorkDefinitionDescriptor, change: GraphChange, logicalType: string | undefined): boolean {
  const eventMatch = change.kind === 'record-created' || change.kind === 'record-version-created'
    ? definition.triggers.recordEvents.includes(change.kind)
    : definition.triggers.relationshipEvents.includes(change.kind);
  if (!eventMatch) return false;
  if (definition.triggers.logicalTypes.length > 0 && logicalType !== undefined && !definition.triggers.logicalTypes.includes(logicalType)) return false;
  if (definition.triggers.logicalTypes.length > 0 && logicalType === undefined) return false;
  if (change.relationship && definition.triggers.predicates.length > 0 && !definition.triggers.predicates.includes(change.relationship.predicate)) return false;
  return true;
}

function exactActivationMatches(activation: { readonly definitionVersion: string; readonly descriptorDigest: string; readonly moduleRelease: { readonly moduleId: string; readonly moduleVersion: string; readonly sourceIntegrity: string } }, definition: AgentWorkDefinitionDescriptor): boolean {
  return activation.definitionVersion === definition.definitionVersion
    && activation.descriptorDigest === definition.descriptorDigest
    && activation.moduleRelease.moduleId === definition.moduleRelease.moduleId
    && activation.moduleRelease.moduleVersion === definition.moduleRelease.moduleVersion
    && activation.moduleRelease.sourceIntegrity === definition.moduleRelease.sourceIntegrity;
}

export class AgentWorkReadinessCycle {
  private readonly storage: Pick<StorageProvider, 'query' | 'withTransaction'>;
  private readonly namespace: string;
  private readonly batchSize: number;
  private readonly now: () => string;
  private readonly journal: GraphChangeJournalReader;
  private readonly records: PostgresAgentWorkRecordReader;
  private readonly activation: AgentWorkActivationService;
  private readonly admission: AgentWorkDefinitionAdmission;
  private readonly generation: AgentWorkAdmissionGeneration;
  private readonly coordinator: AgentWorkBatchCoordinator;

  constructor(options: AgentWorkReadinessCycleOptions) {
    this.storage = options.storage;
    this.namespace = options.namespace?.trim() || process.env.VDB_AGENT_WORK_NAMESPACE?.trim() || 'default';
    this.batchSize = positiveInteger(options.batchSize ?? Number(process.env.VDB_AGENT_WORK_BATCH_SIZE ?? 100), 100);
    this.now = options.now ?? (() => new Date().toISOString());
    this.journal = new PostgresGraphChangeJournal(this.storage);
    this.records = new PostgresAgentWorkRecordReader(this.storage);
    this.activation = new AgentWorkActivationService(this.storage, new PostgresAgentWorkActivationRepository(this.storage), new PostgresAgentWorkReleaseResolver(this.storage), this.now);
    this.admission = new AgentWorkDefinitionAdmission();
    for (const loaded of options.modules.getAll()) {
      this.admission.admit({
        moduleId: loaded.module.id,
        moduleVersion: loaded.module.version,
        sourceIntegrity: loaded.source.sourceIntegrity! as `sha256:${string}`,
        definitions: loaded.module.agentWorkDefinitions ?? [],
        directTargetProviders: loaded.module.workflowTargetProviders ?? [],
        directReadinessProviders: loaded.module.workflowReadinessProviders ?? [],
      });
    }
    this.generation = this.admission.generation;
    const targetProviders = new AdmittedProviderRegistry(this.generation.targetProviders);
    const readinessProviders = new AdmittedProviderRegistry(this.generation.readinessProviders);
    const activationRepository = new PostgresAgentWorkActivationRepository(this.storage);
    this.coordinator = new AgentWorkBatchCoordinator(
      this.storage,
      activationRepository,
      targetProviders as never,
      readinessProviders as never,
      new PostgresWorkflowTargetRegistrationRepository(this.storage),
      new PostgresWorkflowProjectionRepository(this.storage),
      this.now,
    );
  }

  async processCycle(): Promise<AgentWorkReadinessCycleResult> {
    let processedDefinitions = 0;
    let processedChanges = 0;
    let queuedTargets = 0;
    let failedDefinitions = 0;
    for (const admitted of this.generation.definitions) {
      try {
        const existing = await this.activation.get(this.namespace, admitted.descriptor.definitionId);
        if (existing && existing.state !== 'disabled' && !exactActivationMatches(existing, admitted.descriptor)) throw new Error('AGENT_WORK_ACTIVE_DEFINITION_IDENTITY_MISMATCH');
        const activation = existing && existing.state !== 'disabled'
          ? existing
          : await this.activation.activate({ namespace: this.namespace, descriptor: admitted.descriptor, bootstrapPolicy: { mode: 'from-current-head' } });
        if (activation.state !== 'active') continue;
        const cursor = await this.activation.getCursor(this.namespace, admitted.descriptor.definitionId, activation.activationGeneration);
        if (!cursor || cursor.state !== 'active') continue;
        const planner = new AgentWorkDiscoveryPlanner(this.journal, this.records);
        const plan = await planner.plan({
          namespace: this.namespace,
          definition: admitted.descriptor,
          activationGeneration: activation.activationGeneration,
          expectedPriorHighWaterMark: cursor.committedHighWaterMark,
          limit: Math.min(this.batchSize, admitted.descriptor.bounds.maxBatchSize),
          discover: (changes, records) => this.discover(admitted.descriptor, admitted.components, changes, records),
        });
        processedDefinitions += 1;
        if (plan.changes.length === 0) continue;
        const receipt = await this.coordinator.commitBatch(plan);
        processedChanges += plan.changes.length;
        queuedTargets += receipt.queuedCount;
      } catch {
        failedDefinitions += 1;
      }
    }
    return Object.freeze({ processedDefinitions, processedChanges, queuedTargets, failedDefinitions });
  }

  getDefinitionCount(): number { return this.generation.definitions.length; }

  private async discover(definition: AgentWorkDefinitionDescriptor, components: ReadonlyMap<string, unknown>, changes: readonly GraphChange[], records: WorkflowTargetRecordReader): Promise<readonly AgentWorkDiscoveryTargetIntent[]> {
    const provider = new AdmittedProviderRegistry(this.generation.targetProviders).resolve(definition.workflow.providerId, definition.workflow.providerVersion) as WorkflowTargetProvider;
    const discovered: AgentWorkDiscoveryTargetIntent[] = [];
    const handler = definition.targetDiscovery ? components.get(definition.targetDiscovery.componentId) as AgentWorkTargetDiscoveryHandler : undefined;
    for (const change of changes) {
      const candidateRef = change.recordRef ?? change.relationship?.from;
      const candidate = candidateRef ? await records.getExact(candidateRef) : null;
      if (!eventMatches(definition, change, candidate?.logicalType)) continue;
      const sourceRefs = handler
        ? await handler({ definition, change, records }) as readonly QualifiedRecordVersionRef[]
        : changeRefs(change);
      for (const source of sourceRefs.slice(0, definition.targets.maxTargetsPerSourceChange)) {
        const sourceRecord = await records.getExact(source);
        if (!sourceRecord) continue;
        const target = await provider.resolveTarget(sourceRecord);
        if (!target) continue;
        discovered.push({ source, target, changedRefs: changeRefs(change), sourceIdempotencyKey: `agent-work:${definition.definitionId}:${change.sequence}:${source.namespace}:${source.logicalId}:${source.recordId}:${source.version}` });
      }
    }
    return discovered;
  }
}