import { DomainError } from '../contracts/DomainError.js';
import type { RuntimeModuleIdentity } from './moduleIdentity.js';

export interface ModuleUnavailableDetails { readonly moduleId: string; readonly operation: 'install' | 'load' | 'read' | 'write' | 'validate'; readonly namespace?: string; readonly installationStatus?: 'active' | 'disabled' | 'unavailable'; readonly repairHint?: string; readonly definitionLogicalId?: string; readonly definitionRecordId?: string; readonly expectedModuleVersion?: string; readonly actualModuleVersion?: string; readonly reason?: 'module-not-active' | 'module-version-mismatch'; }
export class ModuleUnavailableError extends DomainError<ModuleUnavailableDetails> { readonly kind = 'MODULE_UNAVAILABLE'; constructor(details: ModuleUnavailableDetails, options?: ErrorOptions) { super(`Module '${details.moduleId}' is unavailable for ${details.operation}.`, details, options); this.name = 'ModuleUnavailableError'; } }

export interface ModuleSourceRejectedDetails { readonly moduleId: string; readonly sourceKind: 'local-path' | 'package'; readonly sourceLocation: string; readonly reason: string; readonly trustedLocalRoots?: readonly string[]; readonly allowPackageResolution?: boolean; }
export class ModuleSourceRejectedError extends DomainError<ModuleSourceRejectedDetails> { readonly kind = 'MODULE_SOURCE_REJECTED'; constructor(details: ModuleSourceRejectedDetails, options?: ErrorOptions) { super(`Module source for '${details.moduleId}' was rejected: ${details.reason}`, details, options); this.name = 'ModuleSourceRejectedError'; } }

export interface ModuleIntegrityDetails { readonly moduleId: string; readonly expected: string; readonly actual?: string; readonly algorithm?: string; readonly sourceLocation?: string; }
export class ModuleIntegrityError extends DomainError<ModuleIntegrityDetails> { readonly kind = 'MODULE_INTEGRITY_INVALID'; constructor(details: ModuleIntegrityDetails, options?: ErrorOptions) { super(`Module integrity verification failed for '${details.moduleId}'.`, details, options); this.name = 'ModuleIntegrityError'; } }

/** One active persisted installation participating in an executable-identity conflict. */
export interface ModuleConflictIdentity extends RuntimeModuleIdentity {
  readonly namespace: string;
  readonly installationLogicalId: string;
}

/** Stable, complete conflict diagnostics; identities are sorted by namespace then logical ID. */
export interface ModuleConflictDetails {
  readonly moduleId: string;
  readonly identities: readonly ModuleConflictIdentity[];
  readonly conflictingFields: readonly (keyof RuntimeModuleIdentity)[];
  readonly repairHint: string;
}
export class ModuleConflictError extends DomainError<ModuleConflictDetails> { readonly kind = 'MODULE_CONFLICT'; constructor(details: ModuleConflictDetails, options?: ErrorOptions) { super(`Conflicting runtime identity for module '${details.moduleId}'.`, details, options); this.name = 'ModuleConflictError'; } }

export interface ModuleInstallationInUseDetails { readonly moduleId: string; readonly namespace: string; readonly dependencies: Readonly<Record<'activeDefinitionProjections' | 'activeGovernedRelationships' | 'currentModuleSchemas', number>>; readonly repairHint: string; }
/** A destructive projection purge is prohibited while governed active data remains. */
export class ModuleInstallationInUseError extends DomainError<ModuleInstallationInUseDetails> { readonly kind = 'MODULE_INSTALLATION_IN_USE'; constructor(details: ModuleInstallationInUseDetails) { super(`Module installation '${details.moduleId}' in namespace '${details.namespace}' still has governed dependencies.`, details); this.name = 'ModuleInstallationInUseError'; } }

/** A changed module policy has existing governed edges and requires an explicit plan. */
export interface ModuleUpgradeCompatibilityDetails { readonly moduleId: string; readonly namespace: string; readonly definitionLogicalId: string; readonly governedRelationshipCount: number; readonly repairHint: string; }
export class ModuleUpgradeCompatibilityError extends DomainError<ModuleUpgradeCompatibilityDetails> { readonly kind = 'MODULE_UPGRADE_COMPATIBILITY_REQUIRED'; constructor(details: ModuleUpgradeCompatibilityDetails) { super(`Module '${details.moduleId}' upgrade changes a policy with governed data.`, details); this.name = 'ModuleUpgradeCompatibilityError'; } }