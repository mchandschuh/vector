import type { StorageProvider, StorageProviderTx } from '../contracts/StorageProvider.js';
import type { AgentWorkDefinitionDescriptor, AgentWorkModuleReleaseBinding } from './contracts.js';

export type AgentWorkActivationState = 'active' | 'paused' | 'failed' | 'disabled';
export type AgentWorkCursorState = 'active' | 'paused' | 'failed';
export type AgentWorkDisableMode =
  | 'stop-new-work-drain-active'
  | 'cancel-unclaimed-fail-active'
  | 'pause-preserve-queue';

export type AgentWorkBootstrapPolicy =
  | { readonly mode: 'from-current-head' }
  | { readonly mode: 'from-sequence'; readonly sequence: bigint };

export interface AgentWorkDefinitionActivation {
  readonly definitionId: string;
  readonly definitionVersion: string;
  readonly descriptorDigest: `sha256:${string}`;
  readonly moduleRelease: AgentWorkModuleReleaseBinding;
  readonly namespace: string;
  readonly activationGeneration: number;
  readonly bootstrapPolicy: AgentWorkBootstrapPolicy;
  readonly state: AgentWorkActivationState;
  readonly disableMode?: AgentWorkDisableMode;
  readonly activatedAt: string;
  readonly updatedAt: string;
  readonly disabledAt?: string;
}

export interface AgentWorkCursor {
  readonly definitionId: string;
  readonly definitionVersion: string;
  readonly descriptorDigest: `sha256:${string}`;
  readonly moduleRelease: AgentWorkModuleReleaseBinding;
  readonly namespace: string;
  readonly activationGeneration: number;
  readonly committedHighWaterMark: bigint;
  readonly state: AgentWorkCursorState;
  readonly updatedAt: string;
}

export interface ActivateAgentWorkDefinitionRequest {
  readonly namespace: string;
  readonly descriptor: AgentWorkDefinitionDescriptor;
  readonly bootstrapPolicy: AgentWorkBootstrapPolicy;
}

export interface AgentWorkReleaseResolver {
  getExact(namespace: string, moduleRelease: AgentWorkModuleReleaseBinding): Promise<AgentWorkModuleReleaseBinding | null>;
}

export interface AgentWorkActivationRepository {
  activateInTransaction(tx: StorageProviderTx, request: PersistActivationRequest): Promise<AgentWorkDefinitionActivation>;
  get(namespace: string, definitionId: string, activationGeneration?: number): Promise<AgentWorkDefinitionActivation | null>;
  getCursor(namespace: string, definitionId: string, activationGeneration: number): Promise<AgentWorkCursor | null>;
  advanceCursor(request: AdvanceAgentWorkCursorRequest): Promise<AgentWorkCursor>;
  disable(request: DisableAgentWorkDefinitionRequest): Promise<AgentWorkDefinitionActivation>;
}

export interface AgentWorkCursorTransactionRepository {
  readCursorInTransaction(tx: StorageProviderTx, namespace: string, definitionId: string, activationGeneration: number): Promise<AgentWorkCursor | null>;
  advanceCursorInTransaction(tx: StorageProviderTx, request: AdvanceAgentWorkCursorRequest): Promise<AgentWorkCursor>;
}

export interface PersistActivationRequest extends ActivateAgentWorkDefinitionRequest {
  readonly now: string;
  readonly head: bigint;
}

export interface AdvanceAgentWorkCursorRequest {
  readonly namespace: string;
  readonly definitionId: string;
  readonly activationGeneration: number;
  readonly expectedCommittedHighWaterMark: bigint;
  readonly throughSequence: bigint;
  readonly now: string;
}

export interface DisableAgentWorkDefinitionRequest {
  readonly namespace: string;
  readonly definitionId: string;
  readonly activationGeneration: number;
  readonly mode: AgentWorkDisableMode;
  readonly now: string;
}

export class AgentWorkActivationError extends Error {
  readonly code = 'AGENT_WORK_ACTIVATION_INVALID';
  constructor(readonly reasonCode: string, message = reasonCode) {
    super(message);
    this.name = 'AgentWorkActivationError';
  }
}

export class AgentWorkActivationConflictError extends Error {
  readonly code = 'AGENT_WORK_ACTIVATION_CONFLICT';
  constructor(readonly reasonCode: 'AGENT_WORK_ACTIVATION_EXISTS' | 'AGENT_WORK_CURSOR_CAS_FAILED') {
    super(reasonCode);
    this.name = 'AgentWorkActivationConflictError';
  }
}

export class AgentWorkActivationUnavailableError extends Error {
  readonly code = 'AGENT_WORK_ACTIVATION_UNAVAILABLE';
  constructor(readonly reasonCode: 'AGENT_WORK_ACTIVATION_NOT_FOUND' | 'AGENT_WORK_MODULE_RELEASE_UNAVAILABLE') {
    super(reasonCode);
    this.name = 'AgentWorkActivationUnavailableError';
  }
}

export class AgentWorkActivationService {
  constructor(
    private readonly storage: Pick<StorageProvider, 'withTransaction'>,
    private readonly repository: AgentWorkActivationRepository,
    private readonly releases: AgentWorkReleaseResolver,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}

  async activate(request: ActivateAgentWorkDefinitionRequest): Promise<AgentWorkDefinitionActivation> {
    validateActivationRequest(request);
    const exactRelease = await this.releases.getExact(request.namespace, request.descriptor.moduleRelease);
    if (!exactRelease || !sameRelease(exactRelease, request.descriptor.moduleRelease)) {
      throw new AgentWorkActivationUnavailableError('AGENT_WORK_MODULE_RELEASE_UNAVAILABLE');
    }
    const now = this.now();
    return this.storage.withTransaction(async (tx) => {
      const headRows = await tx.query<{ sequence: string }>(
        'SELECT COALESCE(MAX(sequence), 0)::text AS sequence FROM graph_change_journal WHERE namespace = $1',
        [request.namespace],
      );
      const head = BigInt(headRows[0]?.sequence ?? '0');
      const sequence = request.bootstrapPolicy.mode === 'from-current-head' ? head : request.bootstrapPolicy.sequence;
      if (sequence > head) throw new AgentWorkActivationError('AGENT_WORK_BOOTSTRAP_SEQUENCE_AHEAD_OF_HEAD');
      return this.repository.activateInTransaction(tx, { ...request, now, head });
    });
  }

  get(namespace: string, definitionId: string, activationGeneration?: number): Promise<AgentWorkDefinitionActivation | null> {
    return this.repository.get(namespace, definitionId, activationGeneration);
  }

  getCursor(namespace: string, definitionId: string, activationGeneration: number): Promise<AgentWorkCursor | null> {
    return this.repository.getCursor(namespace, definitionId, activationGeneration);
  }

  async advanceCursor(request: Omit<AdvanceAgentWorkCursorRequest, 'now'>): Promise<AgentWorkCursor> {
    if (request.throughSequence < request.expectedCommittedHighWaterMark) {
      throw new AgentWorkActivationError('AGENT_WORK_CURSOR_REWIND');
    }
    return this.repository.advanceCursor({ ...request, now: this.now() });
  }

  disable(request: Omit<DisableAgentWorkDefinitionRequest, 'now'>): Promise<AgentWorkDefinitionActivation> {
    if (!request.namespace.trim() || !request.definitionId.trim() || !Number.isSafeInteger(request.activationGeneration) || request.activationGeneration < 1) {
      throw new AgentWorkActivationError('AGENT_WORK_ACTIVATION_IDENTITY_INVALID');
    }
    return this.repository.disable({ ...request, now: this.now() });
  }
}

export class PostgresAgentWorkActivationRepository implements AgentWorkActivationRepository {
  constructor(private readonly storage: Pick<StorageProvider, 'query' | 'withTransaction'>) {}

  async activateInTransaction(tx: StorageProviderTx, request: PersistActivationRequest): Promise<AgentWorkDefinitionActivation> {
    const { descriptor, namespace } = request;
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`agent-work-activation:${namespace}:${descriptor.definitionId}`]);
    const current = await tx.query<ActivationRow>(
      `SELECT * FROM agent_work_definition_activations
       WHERE namespace = $1 AND definition_id = $2
       ORDER BY activation_generation DESC LIMIT 1 FOR UPDATE`,
      [namespace, descriptor.definitionId],
    );
    if (current[0] && current[0].state !== 'disabled') {
      if (sameActivationIdentity(current[0], descriptor, namespace) && sameBootstrapPolicy(current[0], request.bootstrapPolicy)) return toActivation(current[0]);
      throw new AgentWorkActivationConflictError('AGENT_WORK_ACTIVATION_EXISTS');
    }
    const generation = (current[0]?.activation_generation ?? 0) + 1;
    const cursorSequence = request.bootstrapPolicy.mode === 'from-current-head' ? request.head : request.bootstrapPolicy.sequence;
    const activationRows = await tx.query<ActivationRow>(
      `INSERT INTO agent_work_definition_activations (
        namespace, definition_id, definition_version, descriptor_digest,
        module_id, module_version, source_integrity, release_availability,
        activation_generation, bootstrap_mode, bootstrap_sequence, state,
        activated_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'active',$12,$12) RETURNING *`,
      [namespace, descriptor.definitionId, descriptor.definitionVersion, descriptor.descriptorDigest, descriptor.moduleRelease.moduleId, descriptor.moduleRelease.moduleVersion, descriptor.moduleRelease.sourceIntegrity, descriptor.moduleRelease.releaseAvailability, generation, request.bootstrapPolicy.mode, request.bootstrapPolicy.mode === 'from-sequence' ? request.bootstrapPolicy.sequence.toString() : null, request.now],
    );
    await tx.execute(
      `INSERT INTO agent_work_definition_cursors (
        namespace, definition_id, activation_generation, definition_version,
        descriptor_digest, module_id, module_version, source_integrity,
        release_availability, committed_high_water_mark, state, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'active',$11)`,
      [namespace, descriptor.definitionId, generation, descriptor.definitionVersion, descriptor.descriptorDigest, descriptor.moduleRelease.moduleId, descriptor.moduleRelease.moduleVersion, descriptor.moduleRelease.sourceIntegrity, descriptor.moduleRelease.releaseAvailability, cursorSequence.toString(), request.now],
    );
    return toActivation(activationRows[0]);
  }

  async get(namespace: string, definitionId: string, activationGeneration?: number): Promise<AgentWorkDefinitionActivation | null> {
    const rows = await this.storage.query<ActivationRow>(
      `SELECT * FROM agent_work_definition_activations WHERE namespace = $1 AND definition_id = $2 ${activationGeneration === undefined ? 'ORDER BY activation_generation DESC LIMIT 1' : 'AND activation_generation = $3'}`,
      activationGeneration === undefined ? [namespace, definitionId] : [namespace, definitionId, activationGeneration],
    );
    return rows[0] ? toActivation(rows[0]) : null;
  }

  async getCursor(namespace: string, definitionId: string, activationGeneration: number): Promise<AgentWorkCursor | null> {
    const rows = await this.storage.query<CursorRow>('SELECT * FROM agent_work_definition_cursors WHERE namespace = $1 AND definition_id = $2 AND activation_generation = $3', [namespace, definitionId, activationGeneration]);
    return rows[0] ? toCursor(rows[0]) : null;
  }

  async readCursorInTransaction(tx: StorageProviderTx, namespace: string, definitionId: string, activationGeneration: number): Promise<AgentWorkCursor | null> {
    const rows = await tx.query<CursorRow>('SELECT * FROM agent_work_definition_cursors WHERE namespace = $1 AND definition_id = $2 AND activation_generation = $3 FOR UPDATE', [namespace, definitionId, activationGeneration]);
    return rows[0] ? toCursor(rows[0]) : null;
  }

  async advanceCursor(request: AdvanceAgentWorkCursorRequest): Promise<AgentWorkCursor> {
    return this.storage.withTransaction((tx) => this.advanceCursorInTransaction(tx, request));
  }

  async advanceCursorInTransaction(tx: StorageProviderTx, request: AdvanceAgentWorkCursorRequest): Promise<AgentWorkCursor> {
      const headRows = await tx.query<{ sequence: string }>('SELECT COALESCE(MAX(sequence), 0)::text AS sequence FROM graph_change_journal WHERE namespace = $1', [request.namespace]);
      if (request.throughSequence > BigInt(headRows[0]?.sequence ?? '0')) throw new AgentWorkActivationError('AGENT_WORK_CURSOR_AHEAD_OF_HEAD');
      const rows = await tx.query<CursorRow>(
        `UPDATE agent_work_definition_cursors
         SET committed_high_water_mark = $1, updated_at = $2
         WHERE namespace = $3 AND definition_id = $4 AND activation_generation = $5
           AND committed_high_water_mark = $6 AND state = 'active'
         RETURNING *`,
        [request.throughSequence.toString(), request.now, request.namespace, request.definitionId, request.activationGeneration, request.expectedCommittedHighWaterMark.toString()],
      );
      if (!rows[0]) throw new AgentWorkActivationConflictError('AGENT_WORK_CURSOR_CAS_FAILED');
      return toCursor(rows[0]);
  }

  async disable(request: DisableAgentWorkDefinitionRequest): Promise<AgentWorkDefinitionActivation> {
    return this.storage.withTransaction(async (tx) => {
      const rows = await tx.query<ActivationRow>('SELECT * FROM agent_work_definition_activations WHERE namespace = $1 AND definition_id = $2 AND activation_generation = $3 FOR UPDATE', [request.namespace, request.definitionId, request.activationGeneration]);
      if (!rows[0]) throw new AgentWorkActivationUnavailableError('AGENT_WORK_ACTIVATION_NOT_FOUND');
      const state: AgentWorkActivationState = request.mode === 'cancel-unclaimed-fail-active' ? 'disabled' : 'paused';
      const updated = await tx.query<ActivationRow>('UPDATE agent_work_definition_activations SET state = $1, disable_mode = $2, disabled_at = CASE WHEN $1 = \'disabled\' THEN COALESCE(disabled_at, $3) ELSE disabled_at END, updated_at = $3 WHERE namespace = $4 AND definition_id = $5 AND activation_generation = $6 RETURNING *', [state, request.mode, request.now, request.namespace, request.definitionId, request.activationGeneration]);
      await tx.execute('UPDATE agent_work_definition_cursors SET state = $1, updated_at = $2 WHERE namespace = $3 AND definition_id = $4 AND activation_generation = $5', [state === 'disabled' ? 'failed' : 'paused', request.now, request.namespace, request.definitionId, request.activationGeneration]);
      return toActivation(updated[0]);
    });
  }
}

/** Resolves only the active persisted module release with an exact source identity. */
export class PostgresAgentWorkReleaseResolver implements AgentWorkReleaseResolver {
  constructor(private readonly storage: Pick<StorageProvider, 'query'>) {}

  async getExact(namespace: string, moduleRelease: AgentWorkModuleReleaseBinding): Promise<AgentWorkModuleReleaseBinding | null> {
    const rows = await this.storage.query<{
      module_id: string;
      module_version: string;
      source_integrity: `sha256:${string}` | null;
    }>(
      `SELECT module_id, module_version, source_integrity
       FROM installed_modules
       WHERE namespace = $1 AND module_id = $2 AND module_version = $3 AND source_integrity = $4 AND status = 'active'`,
      [namespace, moduleRelease.moduleId, moduleRelease.moduleVersion, moduleRelease.sourceIntegrity],
    );
    const row = rows[0];
    if (!row?.source_integrity) return null;
    return Object.freeze({ ...moduleRelease, moduleId: row.module_id, moduleVersion: row.module_version, sourceIntegrity: row.source_integrity });
  }
}

interface ActivationRow {
  namespace: string; definition_id: string; definition_version: string; descriptor_digest: `sha256:${string}`;
  module_id: string; module_version: string; source_integrity: `sha256:${string}`; release_availability: 'resident-until-drained';
  activation_generation: number; bootstrap_mode: 'from-current-head' | 'from-sequence'; bootstrap_sequence: string | null;
  state: AgentWorkActivationState; disable_mode: AgentWorkDisableMode | null; activated_at: string; updated_at: string; disabled_at: string | null;
}
interface CursorRow {
  namespace: string; definition_id: string; activation_generation: number; definition_version: string; descriptor_digest: `sha256:${string}`;
  module_id: string; module_version: string; source_integrity: `sha256:${string}`; release_availability: 'resident-until-drained';
  committed_high_water_mark: string; state: AgentWorkCursorState; updated_at: string;
}

function validateActivationRequest(request: ActivateAgentWorkDefinitionRequest): void {
  const release = request.descriptor.moduleRelease;
  if (!request.namespace.trim() || !request.descriptor.definitionId.trim() || !request.descriptor.definitionVersion.trim() || !/^sha256:[0-9a-f]{64}$/.test(request.descriptor.descriptorDigest) || !release.moduleId.trim() || !release.moduleVersion.trim() || !/^sha256:[0-9a-f]{64}$/.test(release.sourceIntegrity) || release.releaseAvailability !== 'resident-until-drained' || !request.bootstrapPolicy || !['from-current-head', 'from-sequence'].includes(request.bootstrapPolicy.mode)) throw new AgentWorkActivationError('AGENT_WORK_ACTIVATION_CONTRACT_INVALID');
  if (request.bootstrapPolicy.mode === 'from-sequence' && (typeof request.bootstrapPolicy.sequence !== 'bigint' || request.bootstrapPolicy.sequence < 0n)) throw new AgentWorkActivationError('AGENT_WORK_BOOTSTRAP_SEQUENCE_INVALID');
}
function sameRelease(left: AgentWorkModuleReleaseBinding, right: AgentWorkModuleReleaseBinding): boolean { return left.moduleId === right.moduleId && left.moduleVersion === right.moduleVersion && left.sourceIntegrity === right.sourceIntegrity && left.releaseAvailability === right.releaseAvailability; }
function sameActivationIdentity(row: ActivationRow, descriptor: AgentWorkDefinitionDescriptor, namespace: string): boolean { return row.namespace === namespace && row.definition_version === descriptor.definitionVersion && row.descriptor_digest === descriptor.descriptorDigest && row.module_id === descriptor.moduleRelease.moduleId && row.module_version === descriptor.moduleRelease.moduleVersion && row.source_integrity === descriptor.moduleRelease.sourceIntegrity; }
function sameBootstrapPolicy(row: ActivationRow, policy: AgentWorkBootstrapPolicy): boolean { return row.bootstrap_mode === policy.mode && (policy.mode === 'from-current-head' || row.bootstrap_sequence === policy.sequence.toString()); }
function moduleRelease(row: { module_id: string; module_version: string; source_integrity: `sha256:${string}`; release_availability: 'resident-until-drained' }): AgentWorkModuleReleaseBinding { return { moduleId: row.module_id, moduleVersion: row.module_version, sourceIntegrity: row.source_integrity, releaseAvailability: row.release_availability }; }
function toActivation(row: ActivationRow): AgentWorkDefinitionActivation { return Object.freeze({ definitionId: row.definition_id, definitionVersion: row.definition_version, descriptorDigest: row.descriptor_digest, moduleRelease: Object.freeze(moduleRelease(row)), namespace: row.namespace, activationGeneration: row.activation_generation, bootstrapPolicy: Object.freeze(row.bootstrap_mode === 'from-sequence' ? { mode: row.bootstrap_mode, sequence: BigInt(row.bootstrap_sequence ?? '0') } : { mode: row.bootstrap_mode }), state: row.state, ...(row.disable_mode ? { disableMode: row.disable_mode } : {}), activatedAt: new Date(row.activated_at).toISOString(), updatedAt: new Date(row.updated_at).toISOString(), ...(row.disabled_at ? { disabledAt: new Date(row.disabled_at).toISOString() } : {}) }); }
function toCursor(row: CursorRow): AgentWorkCursor { return Object.freeze({ definitionId: row.definition_id, definitionVersion: row.definition_version, descriptorDigest: row.descriptor_digest, moduleRelease: Object.freeze(moduleRelease(row)), namespace: row.namespace, activationGeneration: row.activation_generation, committedHighWaterMark: BigInt(row.committed_high_water_mark), state: row.state, updatedAt: new Date(row.updated_at).toISOString() }); }