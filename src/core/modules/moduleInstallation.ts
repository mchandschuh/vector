import type { DeclaredModuleSource } from './moduleSourceVerifier.js';
import type { LoadedModule } from './moduleLoader.js';
import type { InstalledModule } from './moduleIdentity.js';
import type { TemporalTransitionRequest } from '../temporal/TemporalLifecycleService.js';

/**
 * Explicit operator acknowledgement for a module upgrade that changes a policy with
 * existing governed edges. The plan is durable operator intent, not an implicit
 * bypass: a future migration executor owns applying any payload remediation.
 */
export interface ModuleUpgradeCompatibilityPlan {
  readonly id: string;
  readonly approvedBy: string;
  readonly description: string;
}

export interface InstallModuleInput {
  readonly moduleId: string;
  readonly namespace: string;
  readonly source?: DeclaredModuleSource;
  readonly expectedVersion?: string;
  readonly configuration?: Readonly<Record<string, unknown>>;
  readonly compatibilityPlan?: ModuleUpgradeCompatibilityPlan;
  /** Core-only marker; module/schema successor work fails closed until lifecycle composition exists. */
  readonly temporalTransition?: TemporalTransitionRequest;
}

export interface InstallModuleResult {
  readonly installation: InstalledModule;
  readonly outcome: 'installed' | 'upgraded' | 'unchanged';
  readonly installedSchemaLogicalIds: readonly string[];
  readonly installedRelationshipDefinitionLogicalIds: readonly string[];
}
/** Resolves a configured, non-active installation candidate only on explicit install. */
export interface ModuleInstallationCandidateResolver {
  load(moduleId: string): Promise<LoadedModule | undefined>;
}

export interface ValidateModuleInput { readonly moduleId: string; readonly namespace: string; }
export interface TransitionModuleInstallationInput { readonly moduleId: string; readonly namespace: string; readonly targetStatus: 'active' | 'disabled' | 'unavailable'; readonly changedBy: string; }
export interface ModuleInstallationTransitionResult { readonly installation: InstalledModule; readonly outcome: 'changed' | 'unchanged'; }
export interface PurgeModuleInstallationInput { readonly moduleId: string; readonly namespace: string; }
export interface ModuleValidationReport {
  readonly moduleId: string;
  readonly namespace: string;
  readonly valid: boolean;
  readonly checks: readonly { readonly code: string; readonly passed: boolean; readonly message: string }[];
}
export interface ModuleInstallationReport {
  readonly installation: InstalledModule;
  readonly runtime: {
    readonly state: 'loaded' | 'not-loaded' | 'not-applicable';
    readonly sourceVerified: boolean;
    readonly identityMatchesInstallation: boolean;
  };
  readonly registration: {
    readonly currentModuleSchemas: number;
    readonly activeDefinitionProjections: number;
    readonly activeGovernedRelationships: number;
  };
}
export interface ModuleDiagnostic {
  readonly moduleId: string;
  readonly namespace?: string;
  readonly severity: 'error' | 'warning' | 'info';
  readonly code: string;
  readonly message: string;
  readonly details?: Readonly<Record<string, unknown>>;
}

/** Persistence/transaction implementation is deliberately deferred to ModuleInstallationService work. */
export interface ModuleInstallationService {
  list(namespace?: string): Promise<readonly InstalledModule[]>;
  listReports(namespace?: string): Promise<readonly ModuleInstallationReport[]>;
  show(input: ValidateModuleInput): Promise<ModuleInstallationReport | undefined>;
  install(input: InstallModuleInput): Promise<InstallModuleResult>;
  validate(input: ValidateModuleInput): Promise<ModuleValidationReport>;
  diagnose(namespace?: string): Promise<readonly ModuleDiagnostic[]>;
  /** Retains the durable projection and history while changing its executable state. */
  transitionStatus(input: TransitionModuleInstallationInput): Promise<ModuleInstallationTransitionResult>;
  /** @internal Guarded administrative purge; no public CLI path exists in Phase 1. */
  purge(input: PurgeModuleInstallationInput): Promise<void>;
}
