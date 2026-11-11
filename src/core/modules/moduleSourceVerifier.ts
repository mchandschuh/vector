import type { ModuleSourceKind, LoadedModuleSource } from './moduleIdentity.js';

export interface DeclaredModuleSource {
  readonly moduleId: string;
  readonly moduleVersion?: string;
  readonly sourceKind: ModuleSourceKind;
  readonly sourceLocation: string;
  readonly entrypoint?: string;
  readonly sourceIntegrity?: string;
}

/** Configuration supplied by a later trusted-source implementation. */
export interface ModuleSourceTrustPolicy {
  readonly trustedLocalRoots: readonly string[];
  readonly allowPackageResolution: boolean;
  readonly requiredIntegrity?: boolean;
}

/** Verifies/canonicalizes a source identity only; executable import belongs to ModuleLoader. */
export interface ModuleSourceVerifier {
  verify(source: DeclaredModuleSource, policy: ModuleSourceTrustPolicy): Promise<LoadedModuleSource>;
}

export interface NodeModuleSourceVerifierOptions {
  /** Operator-controlled base used for relative local paths and package resolution. */
  readonly resolutionBase: string;
  readonly now?: () => string;
}
