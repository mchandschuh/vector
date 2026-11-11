import type { StorageProvider, StorageProviderTx } from '../contracts/StorageProvider.js';
import { createHash } from 'node:crypto';
import type { InstalledModule, LoadedModuleSource } from './moduleIdentity.js';

export interface ExistingModuleInstallation { readonly moduleVersion: string; readonly installationLogicalId: string; readonly installationFingerprint?: string; readonly status: InstalledModule['status']; }
export interface ActiveModuleInstallationWrite { readonly namespace: string; readonly installationLogicalId: string; readonly source: LoadedModuleSource; readonly installationFingerprint: string; readonly configuration: Readonly<Record<string, unknown>>; readonly installedAt: string; readonly installedBy: string; }
export interface ModuleInstallationDependencies { readonly activeDefinitionProjections: number; readonly activeGovernedRelationships: number; readonly currentModuleSchemas: number; }
export interface ModuleInstallationStatusTransition { readonly installation: InstalledModule; readonly changed: boolean; }

/** Owns installed-module projection SQL and persistence-to-DTO mapping. */
export class PostgresModuleInstallationRepository {
  constructor(private readonly storage: StorageProvider) {}
  async list(namespace?: string): Promise<readonly InstalledModule[]> {
    const rows = await this.storage.query<InstalledModuleRow>(`SELECT * FROM installed_modules ${namespace ? 'WHERE namespace = $1' : ''} ORDER BY namespace, module_id`, namespace ? [namespace] : []);
    return rows.map(toInstalledModule);
  }
  async find(tx: StorageProviderTx, namespace: string, moduleId: string): Promise<ExistingModuleInstallation | null> {
    const rows = await tx.query<ExistingModuleInstallationRow>('SELECT module_version, installation_logical_id, installation_fingerprint, status FROM installed_modules WHERE namespace = $1 AND module_id = $2', [namespace, moduleId]);
    return rows[0] ? { moduleVersion: rows[0].module_version, installationLogicalId: rows[0].installation_logical_id, installationFingerprint: rows[0].installation_fingerprint ?? undefined, status: rows[0].status } : null;
  }
  async read(tx: StorageProviderTx, namespace: string, moduleId: string): Promise<InstalledModule | null> {
    const rows = await tx.query<InstalledModuleRow>('SELECT * FROM installed_modules WHERE namespace = $1 AND module_id = $2', [namespace, moduleId]);
    return rows[0] ? toInstalledModule(rows[0]) : null;
  }
  /** Serializes the complete namespace/module installation lifecycle before dependent schema/definition writes. */
  async lockInstallation(tx: StorageProviderTx, namespace: string, moduleId: string): Promise<void> {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`module-installation:${namespace}:${moduleId}`]);
  }
  async upsertActive(tx: StorageProviderTx, write: ActiveModuleInstallationWrite): Promise<InstalledModule> {
    const { namespace, installationLogicalId, source, installationFingerprint, configuration, installedAt, installedBy } = write;
    const installationFingerprintHash = createHash('md5').update(installationFingerprint).digest('hex');
    await tx.execute(`INSERT INTO installed_modules (namespace, module_id, installation_logical_id, module_version, source_kind, source_location, canonical_source_location, entrypoint, source_integrity, api_version, status, installation_fingerprint, configuration, installed_at, installed_by, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'active',$11,$12,$13,$14,$13) ON CONFLICT (namespace,module_id) DO UPDATE SET module_version=EXCLUDED.module_version, source_kind=EXCLUDED.source_kind, source_location=EXCLUDED.source_location, canonical_source_location=EXCLUDED.canonical_source_location, entrypoint=EXCLUDED.entrypoint, source_integrity=EXCLUDED.source_integrity, api_version=EXCLUDED.api_version, status='active', installation_fingerprint=EXCLUDED.installation_fingerprint, configuration=EXCLUDED.configuration, updated_at=EXCLUDED.updated_at`, [namespace, source.moduleId, installationLogicalId, source.moduleVersion, source.sourceKind, source.sourceLocation, source.canonicalSourceLocation, source.entrypoint, source.sourceIntegrity ?? null, source.apiVersion, installationFingerprint, JSON.stringify(configuration), installedAt, installedBy]);
    await tx.execute(`INSERT INTO module_source_revisions (namespace, module_id, revision, module_version, source_kind, source_location, canonical_source_location, entrypoint, source_integrity, api_version, installation_fingerprint, installation_fingerprint_hash, configuration, activated_at, activated_by)
      SELECT $1,$2,COALESCE(MAX(revision), 0) + 1,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14
      FROM module_source_revisions WHERE namespace = $1 AND module_id = $2
      ON CONFLICT (namespace, module_id, installation_fingerprint_hash) DO NOTHING`, [namespace, source.moduleId, source.moduleVersion, source.sourceKind, source.sourceLocation, source.canonicalSourceLocation, source.entrypoint, source.sourceIntegrity ?? null, source.apiVersion, installationFingerprint, installationFingerprintHash, JSON.stringify(configuration), installedAt, installedBy]);
    return { namespace, moduleId: source.moduleId, installationLogicalId, moduleVersion: source.moduleVersion, sourceKind: source.sourceKind, sourceLocation: source.sourceLocation, canonicalSourceLocation: source.canonicalSourceLocation, entrypoint: source.entrypoint, sourceIntegrity: source.sourceIntegrity, apiVersion: source.apiVersion, installedInNamespace: namespace, installedAt, installedBy, status: 'active', configuration };
  }
  async transitionStatus(tx: StorageProviderTx, namespace: string, moduleId: string, targetStatus: InstalledModule['status'], changedAt: string): Promise<ModuleInstallationStatusTransition | null> {
    const rows = await tx.query<InstalledModuleRow>('SELECT * FROM installed_modules WHERE namespace = $1 AND module_id = $2 FOR UPDATE', [namespace, moduleId]);
    const current = rows[0]; if (!current) return null;
    const changed = current.status !== targetStatus;
    if (changed) await tx.execute('UPDATE installed_modules SET status = $1, updated_at = $2 WHERE namespace = $3 AND module_id = $4', [targetStatus, changedAt, namespace, moduleId]);
    return { installation: toInstalledModule({ ...current, status: targetStatus }), changed };
  }
  async dependencies(tx: StorageProviderTx, namespace: string, moduleId: string): Promise<ModuleInstallationDependencies> {
    const rows = await tx.query<ModuleInstallationDependencies>(`SELECT
      (SELECT count(*)::int FROM active_relationship_definitions WHERE namespace = $1 AND module_id = $2) AS "activeDefinitionProjections",
      (SELECT count(*)::int FROM relationships WHERE namespace = $1 AND module_id = $2 AND endpoint_resolution IN ('resolved', 'historical')) AS "activeGovernedRelationships",
      (SELECT count(*)::int FROM logical_records lr JOIN record_versions rv ON rv.record_id = lr.current_record_id AND rv.namespace = lr.namespace WHERE lr.namespace = $1 AND lr.logical_type = 'schema' AND rv.is_current = true AND rv.metadata->>'moduleId' = $2) AS "currentModuleSchemas"`, [namespace, moduleId]);
    return rows[0] ?? { activeDefinitionProjections: 0, activeGovernedRelationships: 0, currentModuleSchemas: 0 };
  }
  async purge(tx: StorageProviderTx, namespace: string, moduleId: string): Promise<void> {
    await tx.execute('DELETE FROM installed_modules WHERE namespace = $1 AND module_id = $2', [namespace, moduleId]);
  }
}

interface ExistingModuleInstallationRow { module_version: string; installation_logical_id: string; installation_fingerprint: string | null; status: InstalledModule['status']; }
interface InstalledModuleRow { namespace: string; module_id: string; installation_logical_id: string; module_version: string; source_kind: InstalledModule['sourceKind']; source_location: string; canonical_source_location: string; entrypoint: string; source_integrity: string | null; api_version: 1; installation_record_id: string | null; installed_at: string; installed_by: string; status: InstalledModule['status']; configuration?: Record<string, unknown>; }
export function toInstalledModule(row: InstalledModuleRow): InstalledModule { return { namespace: row.namespace, moduleId: row.module_id, installationLogicalId: row.installation_logical_id, moduleVersion: row.module_version, sourceKind: row.source_kind, sourceLocation: row.source_location, canonicalSourceLocation: row.canonical_source_location, entrypoint: row.entrypoint, sourceIntegrity: row.source_integrity ?? undefined, apiVersion: row.api_version, installedInNamespace: row.namespace, installationRecordId: row.installation_record_id ?? undefined, installedAt: row.installed_at, installedBy: row.installed_by, status: row.status, configuration: row.configuration }; }