import type { ModuleRegistry } from '../modules/moduleRegistry.js';
import type { RelationshipLintService } from '../relationships/RelationshipLintService.js';

export const AUDIT_SEVERITIES = ['error', 'warning', 'info'] as const;
export type AuditSeverity = (typeof AUDIT_SEVERITIES)[number];
/**
 * Domain providers report stable, operator-actionable findings. `code` remains
 * the backwards-compatible name; `reasonCode` is the audit-matrix vocabulary.
 */
export interface AuditFinding { readonly ruleId: string; readonly owner: string; readonly severity: AuditSeverity; readonly code: string; readonly reasonCode?: string; readonly message: string; readonly affectedRefs?: readonly string[]; readonly exactRefs?: readonly string[]; readonly queryBasis?: string; readonly proof?: Readonly<Record<string, unknown>>; readonly recovery?: string; readonly details?: Readonly<Record<string, unknown>>; }
export interface AuditProviderInput { readonly namespace: string; readonly relationshipLint: Pick<RelationshipLintService, 'lint'>; readonly records: readonly AuditRecordType[]; }
export interface AuditReport { readonly namespace: string; readonly findings: readonly AuditFinding[]; readonly summary: Readonly<Record<AuditSeverity, number>>; }
export interface AuditRecordType { readonly logicalId: string; readonly logicalType: string; readonly version?: number; readonly payload?: Readonly<Record<string, unknown>>; readonly metadata?: Readonly<Record<string, unknown>>; }
export interface AuditRecordTypeRepository { list(namespace: string): Promise<readonly AuditRecordType[]>; }

/** Generic, deterministic module-audit orchestrator. It exposes only audit read facades. */
export class AuditService {
  constructor(private readonly modules: ModuleRegistry, private readonly relationshipLint: RelationshipLintService, private readonly records: AuditRecordTypeRepository = { list: async () => [] }) {}
  async run(namespace: string, ruleIds: readonly string[] = []): Promise<AuditReport> {
    const selected = new Set(ruleIds);
    const records = await this.records.list(namespace); const input: AuditProviderInput = { namespace, relationshipLint: this.relationshipLint, records };
    const owners = new Map<string, string[]>(); for (const loaded of this.modules.getAll()) for (const schema of loaded.module.schemas ?? []) owners.set(schema.targetLogicalType, [...(owners.get(schema.targetLogicalType) ?? []), loaded.module.id]);
    const ownershipFindings: AuditFinding[] = records.flatMap((record) => { const owner = owners.get(record.logicalType) ?? []; return owner.length === 1 ? [] : [{ ruleId: 'core.record-type.ownership', owner: 'core', severity: 'warning', code: owner.length ? 'AMBIGUOUS_RECORD_TYPE_OWNER' : 'UNKNOWN_RECORD_TYPE_OWNER', message: `Record type '${record.logicalType}' has ${owner.length ? 'ambiguous' : 'no'} module ownership.`, affectedRefs: [record.logicalId], details: { logicalType: record.logicalType, moduleIds: owner.sort() } }]; });
    const presentOwners = new Set(records.flatMap((record) => { const owner = owners.get(record.logicalType) ?? []; return owner.length === 1 ? owner : []; }));
    const providers = this.modules.getAll().filter((loaded) => presentOwners.has(loaded.module.id)).flatMap((loaded) => (loaded.module.auditProviders ?? []).map((provider) => ({ moduleId: loaded.module.id, provider }))).sort((a, b) => `${a.moduleId}:${a.provider.id}`.localeCompare(`${b.moduleId}:${b.provider.id}`));
    const findings = [...ownershipFindings, ...(await Promise.all(providers.map(async ({ provider }) => (await provider.audit(input)).filter((finding) => selected.size === 0 || selected.has(finding.ruleId))))).flat()].filter((finding) => selected.size === 0 || selected.has(finding.ruleId)).sort((a, b) => `${a.ruleId}:${a.code}:${a.message}`.localeCompare(`${b.ruleId}:${b.code}:${b.message}`));
    const summary: Record<AuditSeverity, number> = { error: 0, warning: 0, info: 0 };
    for (const finding of findings) summary[finding.severity]++;
    return { namespace, findings, summary };
  }
}

export class PostgresAuditRecordTypeRepository implements AuditRecordTypeRepository {
  constructor(private readonly storage: import('../contracts/StorageProvider.js').StorageProvider) {}
  list(namespace: string): Promise<readonly AuditRecordType[]> { return this.storage.query<AuditRecordType>('SELECT lr.logical_id AS "logicalId", lr.logical_type AS "logicalType", lr.latest_version AS version, rv.payload, rv.metadata FROM logical_records lr JOIN record_versions rv ON rv.record_id = lr.current_record_id AND rv.namespace = lr.namespace WHERE lr.namespace = $1', [namespace]); }
}