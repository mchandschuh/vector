import type { VdbDomainModule } from './domainModule.js';
import type { InstalledModule, LoadedModuleSource } from './moduleIdentity.js';
import type { DeclaredModuleSource } from './moduleSourceVerifier.js';

export interface LoadedModule {
  readonly module: VdbDomainModule;
  readonly source: LoadedModuleSource;
}

export interface ModuleLoadDiagnostic {
  readonly moduleId: string;
  readonly code: 'MODULE_UNAVAILABLE' | 'MODULE_SOURCE_REJECTED' | 'MODULE_INCOMPATIBLE';
  readonly message: string;
  readonly source?: LoadedModuleSource;
  readonly details?: Readonly<Record<string, unknown>>;
}

/** Loading consumes verified sources and never resolves trust or selects conflict winners. */
export interface ModuleLoader {
  loadBootstrap(candidates: readonly DeclaredModuleSource[]): Promise<readonly LoadedModule[]>;
  loadInstalled(installs: readonly InstalledModule[]): Promise<readonly LoadedModule[]>;
}
