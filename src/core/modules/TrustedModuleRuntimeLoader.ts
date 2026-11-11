import type { ModuleLoader, LoadedModule } from './moduleLoader.js';
import type { InstalledModule, LoadedModuleSource, RuntimeModuleIdentity } from './moduleIdentity.js';
import { runtimeModuleIdentityFingerprint } from './moduleIdentity.js';
import type { DeclaredModuleSource, ModuleSourceTrustPolicy, ModuleSourceVerifier } from './moduleSourceVerifier.js';
import { ModuleConflictError, ModuleIntegrityError, type ModuleConflictIdentity } from './moduleErrors.js';

export interface VerifiedModuleImporter { loadVerified(source: LoadedModuleSource): Promise<LoadedModule>; }

/** Composes source verification and executable import behind the domain-neutral loader seam. */
export class TrustedModuleRuntimeLoader implements ModuleLoader {
  constructor(private readonly verifier: ModuleSourceVerifier, private readonly importer: VerifiedModuleImporter, private readonly policy: ModuleSourceTrustPolicy) {}

  async loadBootstrap(candidates: readonly DeclaredModuleSource[]): Promise<readonly LoadedModule[]> {
    return Promise.all(candidates.map(async (candidate) => this.importer.loadVerified(await this.verifier.verify(candidate, this.policy))));
  }

  async loadInstalled(installs: readonly InstalledModule[]): Promise<readonly LoadedModule[]> {
    return Promise.all(installs.map(async (install) => {
      const verified = await this.verifier.verify(declared(install), this.policy);
      const source: LoadedModuleSource = { ...verified, discovery: 'persisted-installation' };
      if (runtimeModuleIdentityFingerprint(source) !== runtimeModuleIdentityFingerprint(install)) {
        throw new ModuleIntegrityError({ moduleId: install.moduleId, expected: runtimeModuleIdentityFingerprint(install), actual: runtimeModuleIdentityFingerprint(source), sourceLocation: install.sourceLocation });
      }
      return this.importer.loadVerified(source);
    }));
  }
}

function declared(install: InstalledModule): DeclaredModuleSource {
  return { moduleId: install.moduleId, moduleVersion: install.moduleVersion, sourceKind: install.sourceKind, sourceLocation: install.sourceLocation, entrypoint: install.entrypoint, sourceIntegrity: install.sourceIntegrity };
}

export function distinctActiveRuntimeIdentities(installs: readonly InstalledModule[]): readonly InstalledModule[] {
  const byId = new Map<string, InstalledModule[]>();
  for (const install of installs) {
    const group = byId.get(install.moduleId) ?? [];
    group.push(install); byId.set(install.moduleId, group);
  }
  const selected: InstalledModule[] = [];
  for (const group of byId.values()) {
    if (new Set(group.map(runtimeModuleIdentityFingerprint)).size > 1) throw conflict(group);
    selected.push(group[0]);
  }
  return selected.sort((left, right) => left.moduleId.localeCompare(right.moduleId));
}

function conflict(installs: readonly InstalledModule[]): ModuleConflictError {
  const fields: Array<keyof RuntimeModuleIdentity> = ['moduleId', 'moduleVersion', 'sourceKind', 'canonicalSourceLocation', 'entrypoint', 'sourceIntegrity', 'apiVersion'];
  const identities: ModuleConflictIdentity[] = installs
    .map(({ namespace, installationLogicalId, moduleId, moduleVersion, sourceKind, canonicalSourceLocation, entrypoint, sourceIntegrity, apiVersion }) => ({ namespace, installationLogicalId, moduleId, moduleVersion, sourceKind, canonicalSourceLocation, entrypoint, sourceIntegrity, apiVersion }))
    .sort((left, right) => left.namespace.localeCompare(right.namespace) || left.installationLogicalId.localeCompare(right.installationLogicalId));
  const details = {
    moduleId: identities[0].moduleId,
    identities,
    conflictingFields: fields.filter((field) => new Set(identities.map((identity) => identity[field])).size > 1),
    repairHint: 'Align every active installation to one verified runtime identity, or disable the incompatible installation before retrying.',
  };
  return new ModuleConflictError(details);
}