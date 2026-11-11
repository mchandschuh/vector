import type { StorageProviderTx } from '../contracts/StorageProvider.js';
import { ModuleUnavailableError } from '../modules/moduleErrors.js';

export interface TemporalPolicyOwner {
  readonly definitionLogicalId: string;
  readonly definitionRecordId: string;
  readonly moduleId: string;
  readonly moduleVersion: string;
}

/**
 * A persisted module installation makes its policy ownership executable-state
 * dependent. Standalone operator definitions have no installation projection and
 * retain their existing generic behavior.
 */
export async function assertTemporalPolicyOwnersCompatibleInTransaction(tx: StorageProviderTx, namespace: string, owners: readonly TemporalPolicyOwner[]): Promise<void> {
  for (const owner of owners) {
    if (owner.moduleId === 'core') continue;
    const rows = await tx.query<{ module_version: string; status: 'active' | 'disabled' | 'unavailable' }>(
      'SELECT module_version, status FROM installed_modules WHERE namespace = $1 AND module_id = $2 FOR SHARE',
      [namespace, owner.moduleId],
    );
    const installation = rows[0];
    if (!installation) continue;
    if (installation.status !== 'active' || installation.module_version !== owner.moduleVersion) {
      throw new ModuleUnavailableError({
        moduleId: owner.moduleId,
        namespace,
        operation: 'write',
        installationStatus: installation.status,
        repairHint: `Restore active ${owner.moduleId}@${owner.moduleVersion} ownership before transitioning definition '${owner.definitionLogicalId}'.`,
        definitionLogicalId: owner.definitionLogicalId,
        definitionRecordId: owner.definitionRecordId,
        expectedModuleVersion: owner.moduleVersion,
        actualModuleVersion: installation.module_version,
        reason: installation.status !== 'active' ? 'module-not-active' : 'module-version-mismatch',
      });
    }
  }
}