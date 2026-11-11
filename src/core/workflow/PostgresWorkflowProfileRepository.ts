import type { StorageProvider } from '../contracts/StorageProvider.js';
import type { DeclareWorkflowProfileRequest, WorkflowProfileAgentSettings, WorkflowProfileDeclaration, WorkflowProfileLifecycleRequest, WorkflowProfileReceipt, WorkflowProfileRepository } from './contracts.js';
import { WorkflowProfileActiveConflictError, WorkflowProfileSourceConflictError, WorkflowProfileUnavailableError } from './errors.js';
import { normalizeWorkflowProfileAgentSettings } from './WorkflowProfileService.js';

type Row = { profile_id: string; declaration_version: number; descriptor_digest: `sha256:${string}`; role_id: string; capability_ids: string[]; allowed_tool_operation_ids: string[]; instruction_artifact: Record<string, unknown> | null; agent_settings: WorkflowProfileAgentSettings; runner_constraints: Record<string, unknown>; filesystem_posture: string; network_posture: string; output_contract_id: string; module_id: string; module_version: string; source_authority: string; source_idempotency_key: string; lifecycle: WorkflowProfileDeclaration['lifecycle']; supersedes_version: number | null; created_at: string; disabled_at: string | null };

export class PostgresWorkflowProfileRepository implements WorkflowProfileRepository {
  constructor(private readonly storage: Pick<StorageProvider, 'query' | 'withTransaction'>) {}
  async declare(request: DeclareWorkflowProfileRequest & { readonly descriptorDigest: `sha256:${string}` }): Promise<WorkflowProfileReceipt> {
    return this.storage.withTransaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`workflow-profile:${request.profileId}`]);
      const bySource = await tx.query<Row>('SELECT * FROM workflow_profile_declarations WHERE source_authority = $1 AND source_idempotency_key = $2', [request.sourceAuthority, request.sourceIdempotencyKey]);
      if (bySource[0]) { const existing = toProfile(bySource[0]); if (existing.descriptorDigest === request.descriptorDigest) return { status: 'unchanged', profile: existing }; throw new WorkflowProfileSourceConflictError(); }
      const exact = await tx.query<Row>('SELECT * FROM workflow_profile_declarations WHERE profile_id = $1 AND declaration_version = $2', [request.profileId, request.declarationVersion]);
      if (exact[0]) { const existing = toProfile(exact[0]); if (existing.descriptorDigest === request.descriptorDigest) return { status: 'unchanged', profile: existing }; throw new WorkflowProfileSourceConflictError(); }
      if (request.lifecycle === 'enabled') {
        const active = await tx.query<Row>('SELECT * FROM workflow_profile_declarations WHERE profile_id = $1 AND lifecycle = \'enabled\'', [request.profileId]);
        if (active[0]) {
          if (request.supersedesVersion !== active[0].declaration_version) throw new WorkflowProfileActiveConflictError();
          await tx.execute('UPDATE workflow_profile_declarations SET lifecycle = \'superseded\', disabled_at = NOW() WHERE profile_id = $1 AND declaration_version = $2', [request.profileId, active[0].declaration_version]);
        }
      }
      const rows = await tx.query<Row>(`INSERT INTO workflow_profile_declarations (profile_id, declaration_version, descriptor_digest, role_id, capability_ids, allowed_tool_operation_ids, instruction_artifact, agent_settings, runner_constraints, filesystem_posture, network_posture, output_contract_id, module_id, module_version, source_authority, source_idempotency_key, lifecycle, supersedes_version) VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,$8::jsonb,$9::jsonb,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING *`, [request.profileId, request.declarationVersion, request.descriptorDigest, request.roleId, JSON.stringify(request.capabilityIds), JSON.stringify(request.allowedToolOperationIds), request.instructionArtifact ? JSON.stringify(request.instructionArtifact) : null, JSON.stringify(request.agentSettings), JSON.stringify(request.runnerConstraints), request.filesystemPosture, request.networkPosture, request.outputContractId, request.moduleId, request.moduleVersion, request.sourceAuthority, request.sourceIdempotencyKey, request.lifecycle ?? 'enabled', request.supersedesVersion ?? null]);
      return { status: 'created', profile: toProfile(rows[0]) };
    });
  }
  async getExact(profileId: string, declarationVersion: number): Promise<WorkflowProfileDeclaration | null> { const rows = await this.storage.query<Row>('SELECT * FROM workflow_profile_declarations WHERE profile_id = $1 AND declaration_version = $2', [profileId, declarationVersion]); return rows[0] ? toProfile(rows[0]) : null; }
  async getEnabled(profileId: string): Promise<WorkflowProfileDeclaration | null> { const rows = await this.storage.query<Row>('SELECT * FROM workflow_profile_declarations WHERE profile_id = $1 AND lifecycle = \'enabled\'', [profileId]); if (rows.length > 1) throw new WorkflowProfileUnavailableError('WORKFLOW_PROFILE_AMBIGUOUS'); return rows[0] ? toProfile(rows[0]) : null; }
  async disable(request: WorkflowProfileLifecycleRequest): Promise<WorkflowProfileDeclaration> {
    return this.storage.withTransaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`workflow-profile:${request.profileId}`]);
      const rows = await tx.query<Row>('SELECT * FROM workflow_profile_declarations WHERE profile_id = $1 AND declaration_version = $2 FOR UPDATE', [request.profileId, request.declarationVersion]);
      if (!rows[0]) throw new WorkflowProfileUnavailableError('WORKFLOW_PROFILE_NOT_FOUND');
      const current = toProfile(rows[0]);
      if (current.lifecycle === 'disabled') return current;
      const updated = await tx.query<Row>('UPDATE workflow_profile_declarations SET lifecycle = \'disabled\', disabled_at = NOW() WHERE profile_id = $1 AND declaration_version = $2 RETURNING *', [request.profileId, request.declarationVersion]);
      return toProfile(updated[0]);
    });
  }
}
function toProfile(row: Row): WorkflowProfileDeclaration {
  let agentSettings: WorkflowProfileAgentSettings;
  try { agentSettings = normalizeWorkflowProfileAgentSettings(row.agent_settings); } catch { throw new WorkflowProfileUnavailableError('WORKFLOW_PROFILE_AGENT_SETTINGS_INVALID'); }
  return Object.freeze({ profileId: row.profile_id, declarationVersion: row.declaration_version, descriptorDigest: row.descriptor_digest, roleId: row.role_id, capabilityIds: Object.freeze([...row.capability_ids]), allowedToolOperationIds: Object.freeze([...row.allowed_tool_operation_ids]), ...(row.instruction_artifact ? { instructionArtifact: Object.freeze(row.instruction_artifact as unknown as WorkflowProfileDeclaration['instructionArtifact']) } : {}), agentSettings, runnerConstraints: Object.freeze(structuredClone(row.runner_constraints)), filesystemPosture: row.filesystem_posture, networkPosture: row.network_posture, outputContractId: row.output_contract_id, moduleId: row.module_id, moduleVersion: row.module_version, sourceAuthority: row.source_authority, sourceIdempotencyKey: row.source_idempotency_key, lifecycle: row.lifecycle, ...(row.supersedes_version ? { supersedesVersion: row.supersedes_version } : {}), createdAt: new Date(row.created_at).toISOString(), ...(row.disabled_at ? { disabledAt: new Date(row.disabled_at).toISOString() } : {}) });
}
