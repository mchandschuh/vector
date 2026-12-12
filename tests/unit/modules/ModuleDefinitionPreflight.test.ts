import { afterEach, describe, expect, it } from 'vitest';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { ModuleDefinitionPreflight } from '../../../src/core/modules/ModuleDefinitionPreflight.js';
import { ModuleSourceRejectedError } from '../../../src/core/modules/moduleErrors.js';
import { getInstallableDefinitions, readModuleCatalog, resolveCatalogArtifact } from '../../../src/core/schemas/ModuleCatalog.js';

// A domain module is its own repository; the preflight audits it together with the core module.
const fixtureModule = join(process.cwd(), 'tests', 'fixtures', 'modules', 'temporal-portability');
const moduleId = 'temporal-portability-audit';
const reservedArtifact = 'schemas/definitions/relationships/portableReserved.definition.json';
const temporaryRoots: string[] = [];

afterEach(async () => { await Promise.all(temporaryRoots.splice(0).map((root) => rm(root, { recursive: true, force: true }))); });

/** Copy the fixture module into a directory named `vector-module-<moduleId>`, as a module repository is named. */
async function moduleRepository(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'vector-preflight-')); temporaryRoots.push(root);
  const repository = join(root, `vector-module-${moduleId}`);
  await cp(fixtureModule, repository, { recursive: true });
  return repository;
}

/** Add a future-reserved relationship definition to the module's catalog. */
async function addReservedDefinition(repository: string): Promise<void> {
  const source = JSON.parse(await readFile(join(repository, 'schemas/definitions/relationships/portableNever.definition.json'), 'utf8')) as { logicalId: string; title: string; payload: Record<string, unknown> };
  source.logicalId = 'relationship_temporal_portability_reserved';
  source.title = 'Portable reserved policy';
  source.payload = { ...source.payload, predicate: 'portableReserved', inversePredicate: 'portableReservedBy' };
  await writeFile(join(repository, reservedArtifact), `${JSON.stringify(source)}\n`);
  const catalogFile = join(repository, 'module-catalog.json');
  const catalog = JSON.parse(await readFile(catalogFile, 'utf8')) as { definitions: unknown[] };
  catalog.definitions.push({ artifact: reservedArtifact, kind: 'relationship', installStatus: 'future-reserved', predicate: 'portableReserved', supportStatement: 'Reserved vocabulary only; not installable.', runtimePrerequisites: ['future-runtime-and-contract-completion'] });
  await writeFile(catalogFile, `${JSON.stringify(catalog)}\n`);
}

async function loaded(repository: string, overrides: { artifactPaths?: readonly string[] } = {}) {
  const catalogFile = join(repository, 'module-catalog.json');
  const catalog = await readModuleCatalog(catalogFile);
  const paths = overrides.artifactPaths ?? getInstallableDefinitions(catalog)
    .map((entry) => relative(repository, resolveCatalogArtifact(catalogFile, entry)));
  return {
    module: {
      id: moduleId, version: '1.0.0',
      schemas: paths.filter((path) => path.includes('/records/')).map((artifactPath, index) => ({ artifactPath, logicalId: `schema-${index}` })),
      relationshipDefinitions: paths.filter((path) => path.includes('/relationships/')).map((artifactPath) => ({ artifactPath, definition: {} })),
    },
    source: { moduleId, sourceKind: 'local-path' as const, sourceLocation: repository, canonicalSourceLocation: repository },
  };
}

describe('ModuleDefinitionPreflight', () => {
  it('accepts a runtime contribution set matching the audited enabled catalog exactly', async () => {
    const repository = await moduleRepository();
    await addReservedDefinition(repository);
    await expect(new ModuleDefinitionPreflight().assertInstallable(await loaded(repository) as never)).resolves.toBeUndefined();
  });

  it('rejects a runtime contribution that substitutes a reserved catalog artifact', async () => {
    const repository = await moduleRepository();
    await addReservedDefinition(repository);
    const selected = (await loaded(repository)).module.relationshipDefinitions.map((definition) => definition.artifactPath);
    const candidate = await loaded(repository, { artifactPaths: [...selected.slice(1), reservedArtifact] });
    await expect(new ModuleDefinitionPreflight().assertInstallable(candidate as never)).rejects.toMatchObject({ details: { reason: 'runtime contributions must match the unique catalog-selected module artifacts exactly' } });
  });

  it('rejects a catalog identity that differs from the loaded stable module ID', async () => {
    const repository = await moduleRepository();
    const catalogFile = join(repository, 'module-catalog.json');
    const catalog = JSON.parse(await readFile(catalogFile, 'utf8')) as { moduleId: string };
    catalog.moduleId = 'other-module';
    await writeFile(catalogFile, `${JSON.stringify(catalog)}\n`);

    await expect(new ModuleDefinitionPreflight().assertInstallable(await loaded(repository) as never)).rejects.toMatchObject({ details: { reason: 'definition preflight failed: MODULE_CATALOG_ID_MISMATCH' } });
  });

  it('audits the module against the core module found outside it', async () => {
    const repository = await moduleRepository();
    const missingCore = join(repository, 'no-core-here');
    const rejection = new ModuleDefinitionPreflight(undefined, () => missingCore).assertInstallable(await loaded(repository) as never);
    await expect(rejection).rejects.toBeInstanceOf(ModuleSourceRejectedError);
    await expect(rejection).rejects.toMatchObject({ details: { reason: expect.stringContaining('definition preflight failed') } });
  });
});
