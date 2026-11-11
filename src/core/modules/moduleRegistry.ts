import type { LoadedModule } from './moduleLoader.js';
import { hasValidModuleIdentity, runtimeModuleIdentityFingerprint } from './moduleIdentity.js';
import { ModuleConflictError } from './moduleErrors.js';
import { RegistryCollisionError } from '../contracts/RegistryCollisionError.js';

/** @deprecated Use ModuleConflictError. Retained for public compatibility. */
export class ModuleRegistryConflictError extends ModuleConflictError {
  constructor(readonly moduleId: string, readonly existing: LoadedModule, readonly candidate: LoadedModule) {
    super({
      moduleId,
      identities: [existing.source, candidate.source]
        .map((source) => ({ ...source, namespace: 'runtime-registry', installationLogicalId: `runtime-registry:${source.moduleId}` }))
        .sort((left, right) => left.installationLogicalId.localeCompare(right.installationLogicalId)),
      conflictingFields: conflictingFields(existing, candidate),
      repairHint: 'Register only one verified runtime identity for this module ID.',
    });
    this.name = 'ModuleRegistryConflictError';
  }
}

function conflictingFields(existing: LoadedModule, candidate: LoadedModule): readonly (keyof import('./moduleIdentity.js').RuntimeModuleIdentity)[] {
  const fields: Array<keyof import('./moduleIdentity.js').RuntimeModuleIdentity> = ['moduleId', 'moduleVersion', 'sourceKind', 'canonicalSourceLocation', 'entrypoint', 'sourceIntegrity', 'apiVersion'];
  return fields.filter((field) => existing.source[field] !== candidate.source[field]);
}

export interface ModuleRegistry {
  get(moduleId: string): LoadedModule | undefined;
  getAll(): readonly LoadedModule[];
  register(loaded: LoadedModule): void;
}

/** Process-wide registry: identical registrations are idempotent; conflicts never overwrite. */
export class InMemoryModuleRegistry implements ModuleRegistry {
  private readonly modules = new Map<string, LoadedModule>();

  get(moduleId: string): LoadedModule | undefined { return this.modules.get(moduleId); }

  getAll(): readonly LoadedModule[] {
    return [...this.modules.values()].sort((left, right) => left.module.id.localeCompare(right.module.id));
  }

  register(loaded: LoadedModule): void {
    if (!hasValidModuleIdentity(loaded.source) || !hasValidModuleIdentity({ moduleId: loaded.module.id, moduleVersion: loaded.module.version, entrypoint: loaded.source.entrypoint })) {
      throw new ModuleRegistryConflictError(loaded.module.id, loaded, loaded);
    }
    if (loaded.module.id !== loaded.source.moduleId) {
      throw new ModuleRegistryConflictError(loaded.module.id, loaded, loaded);
    }
    const existing = this.modules.get(loaded.module.id);
    if (!existing) { this.modules.set(loaded.module.id, loaded); return; }
    if (runtimeModuleIdentityFingerprint(existing.source) !== runtimeModuleIdentityFingerprint(loaded.source)) {
      throw new ModuleRegistryConflictError(loaded.module.id, existing, loaded);
    }
    throw new RegistryCollisionError({ kind: 'module-id', key: loaded.module.id, existing: { source: 'module', moduleId: existing.module.id }, candidate: { source: 'module', moduleId: loaded.module.id }, policy: 'rejected', repairHint: 'Load each module ID exactly once after persisted installation identities have been deduplicated.' });
  }
}
