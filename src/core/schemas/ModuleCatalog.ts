import { readFile, stat } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';

export const moduleInstallStatuses = ['phase-1-enabled', 'phase-2-enabled', 'phase-6-enabled', 'phase-7-enabled', 'phase-9-enabled', 'future-reserved', 'core-bootstrap', 'core-system'] as const;
export type ModuleInstallStatus = (typeof moduleInstallStatuses)[number];
export type ModuleCatalogDefinitionKind = 'record' | 'relationship';

export interface ModuleCatalogEntry {
  artifact: string;
  kind: ModuleCatalogDefinitionKind;
  installStatus: ModuleInstallStatus;
  logicalType?: string;
  predicate?: string;
  supportStatement: string;
  runtimePrerequisites: string[];
}

export interface ModuleCatalog {
  formatVersion: 1;
  moduleId: string;
  catalogVersion: string;
  definitions: ModuleCatalogEntry[];
}

export class ModuleCatalogError extends Error {
  constructor(message: string) { super(message); this.name = 'ModuleCatalogError'; }
}

/** Reads trusted module-release metadata; this data selects installation inputs but is never persisted inside a definition payload. */
export async function readModuleCatalog(catalogFile: string): Promise<ModuleCatalog> {
  let value: unknown;
  try { value = JSON.parse(await readFile(catalogFile, 'utf8')); }
  catch (error) { throw new ModuleCatalogError(`Unable to read module catalog ${catalogFile}: ${error instanceof Error ? error.message : String(error)}`); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ModuleCatalogError(`Module catalog ${catalogFile} must be an object.`);
  const catalog = value as Partial<ModuleCatalog>;
  if (catalog.formatVersion !== 1 || typeof catalog.moduleId !== 'string' || !catalog.moduleId || typeof catalog.catalogVersion !== 'string' || !catalog.catalogVersion || !Array.isArray(catalog.definitions)) {
    throw new ModuleCatalogError(`Module catalog ${catalogFile} is missing formatVersion, moduleId, catalogVersion, or definitions.`);
  }
  for (const entry of catalog.definitions) validateEntry(entry, catalogFile);
  return catalog as ModuleCatalog;
}

/**
 * Returns definitions declared installable by a module release. Phase capability is
 * encoded in module metadata: any `phase-N-enabled` status is selected without a
 * core branch for a particular domain phase; protected core bootstrap remains selected.
 */
export function getInstallableDefinitions(catalog: ModuleCatalog): readonly ModuleCatalogEntry[] {
  return catalog.definitions.filter((entry) => entry.installStatus === 'core-bootstrap' || /^phase-[1-9][0-9]*-enabled$/.test(entry.installStatus));
}

/** Resolves an entry without allowing it to escape the catalog's module root. */
export function resolveCatalogArtifact(catalogFile: string, entry: ModuleCatalogEntry): string {
  const moduleRoot = dirname(catalogFile);
  const artifact = resolve(moduleRoot, entry.artifact);
  if (relative(moduleRoot, artifact).startsWith('..')) throw new ModuleCatalogError(`Catalog artifact escapes module root: ${entry.artifact}`);
  return artifact;
}

/** Reads the catalog and returns verified, catalog-selected artifact paths for an installer. */
export async function getInstallableArtifactPaths(catalogFile: string): Promise<readonly string[]> {
  const catalog = await readModuleCatalog(catalogFile);
  const paths = getInstallableDefinitions(catalog).map((entry) => resolveCatalogArtifact(catalogFile, entry));
  await Promise.all(paths.map(async (artifact) => {
    try {
      if (!(await stat(artifact)).isFile()) throw new ModuleCatalogError(`Catalog artifact is not a file: ${artifact}`);
    } catch (error) {
      if (error instanceof ModuleCatalogError) throw error;
      throw new ModuleCatalogError(`Catalog artifact does not exist: ${artifact}`);
    }
  }));
  return paths;
}

function validateEntry(entry: ModuleCatalogEntry, catalogFile: string): void {
  if (!entry || typeof entry !== 'object' || typeof entry.artifact !== 'string' || !entry.artifact || (entry.kind !== 'record' && entry.kind !== 'relationship') || !moduleInstallStatuses.includes(entry.installStatus) || typeof entry.supportStatement !== 'string' || entry.supportStatement.trim().length < 20 || !Array.isArray(entry.runtimePrerequisites) || entry.runtimePrerequisites.some((value) => typeof value !== 'string' || !value.trim())) {
    throw new ModuleCatalogError(`Invalid definition entry in ${catalogFile}.`);
  }
  if ((entry.kind === 'record') === !entry.logicalType || (entry.kind === 'relationship' && !entry.predicate && entry.installStatus !== 'core-bootstrap')) throw new ModuleCatalogError(`Catalog entry ${entry.artifact} must declare its ${entry.kind === 'record' ? 'logicalType' : 'predicate'}.`);
}
