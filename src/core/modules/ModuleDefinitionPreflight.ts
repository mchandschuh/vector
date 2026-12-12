import { resolve } from 'node:path';
import { coreModuleRoot as shippedCoreModuleRoot } from './moduleLocations.js';
import { DefinitionArtifactAuditor } from '../schemas/DefinitionArtifactAuditor.js';
import { getInstallableDefinitions, readModuleCatalog, resolveCatalogArtifact } from '../schemas/ModuleCatalog.js';
import { ModuleSourceRejectedError } from './moduleErrors.js';
import type { LoadedModule } from './moduleLoader.js';

/**
 * Binds executable module contributions to the audited catalog artifacts in the
 * same verified module tree. This runs before the installation transaction.
 */
export class ModuleDefinitionPreflight {
  constructor(
    private readonly auditor = new DefinitionArtifactAuditor(),
    private readonly coreModuleRoot: () => string = shippedCoreModuleRoot,
  ) {}

  async assertInstallable(loaded: LoadedModule): Promise<void> {
    const moduleRoot = resolve(loaded.source.canonicalSourceLocation);
    // The audit covers this module and the core module that ships with Vector.
    const report = await this.auditor.auditModules({ coreRoot: this.coreModuleRoot(), moduleRoots: [moduleRoot] });
    if (!report.valid) this.reject(loaded, `definition preflight failed: ${report.issues.map((issue) => issue.code).join(', ')}`);

    const catalogFile = resolve(moduleRoot, 'module-catalog.json');
    const catalog = await readModuleCatalog(catalogFile);
    if (catalog.moduleId !== loaded.module.id) this.reject(loaded, 'module catalog identity does not match loaded module identity');
    const selected = getInstallableDefinitions(catalog).filter((entry) => entry.installStatus !== 'core-bootstrap');
    const selectedPaths = new Set(selected.map((entry) => resolveCatalogArtifact(catalogFile, entry)));
    const contributedPaths = [
      ...loaded.module.schemas.map((schema) => resolve(moduleRoot, schema.artifactPath)),
      ...loaded.module.relationshipDefinitions.map((definition) => resolve(moduleRoot, definition.artifactPath)),
    ];
    if (contributedPaths.length !== selectedPaths.size || contributedPaths.some((path) => !selectedPaths.has(path)) || new Set(contributedPaths).size !== contributedPaths.length) {
      this.reject(loaded, 'runtime contributions must match the unique catalog-selected module artifacts exactly');
    }
  }

  private reject(loaded: LoadedModule, reason: string): never {
    throw new ModuleSourceRejectedError({ moduleId: loaded.module.id, sourceKind: loaded.source.sourceKind, sourceLocation: loaded.source.sourceLocation, reason });
  }
}