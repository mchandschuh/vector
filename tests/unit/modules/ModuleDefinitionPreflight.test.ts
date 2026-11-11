import { describe, expect, it } from 'vitest';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach } from 'vitest';
import { ModuleDefinitionPreflight } from '../../../src/core/modules/ModuleDefinitionPreflight.js';
import { ModuleSourceRejectedError } from '../../../src/core/modules/moduleErrors.js';
import { getInstallableDefinitions, readModuleCatalog, resolveCatalogArtifact } from '../../../src/core/schemas/ModuleCatalog.js';

const modulesRoot = join(process.cwd(), 'modules');
const moduleRoot = join(modulesRoot, 'sdlc');
const temporaryRoots: string[] = [];

afterEach(async () => { await Promise.all(temporaryRoots.splice(0).map((root) => rm(root, { recursive: true, force: true }))); });

async function loaded(overrides: { artifactPaths?: readonly string[] } = {}) {
  const catalogFile = join(moduleRoot, 'module-catalog.json');
  const catalog = await readModuleCatalog(catalogFile);
  const paths = overrides.artifactPaths ?? getInstallableDefinitions(catalog)
    .map((entry) => relative(moduleRoot, resolveCatalogArtifact(catalogFile, entry)));
  return {
    module: {
      id: 'sdlc', version: '1.0.0',
      schemas: paths.filter((path) => path.includes('/records/')).map((artifactPath, index) => ({ artifactPath, logicalId: `schema-${index}` })),
      relationshipDefinitions: paths.filter((path) => path.includes('/relationships/')).map((artifactPath) => ({ artifactPath, definition: {} })),
    },
    source: { moduleId: 'sdlc', sourceKind: 'local-path' as const, sourceLocation: moduleRoot, canonicalSourceLocation: moduleRoot },
  };
}

describe('ModuleDefinitionPreflight', () => {
  it('accepts a runtime contribution set matching the audited enabled catalog exactly', async () => {
    await expect(new ModuleDefinitionPreflight().assertInstallable(await loaded())).resolves.toBeUndefined();
  });

  it('rejects a runtime contribution that substitutes a reserved catalog artifact', async () => {
    const candidate = await loaded({ artifactPaths: ['schemas/definitions/records/sdlc-record-requirement.definition.json', 'schemas/definitions/relationships/sdlc-relationship-revision-of.definition.json'] });
    await expect(new ModuleDefinitionPreflight().assertInstallable(candidate as never)).rejects.toBeInstanceOf(ModuleSourceRejectedError);
  });

  it('rejects a catalog identity that differs from the loaded stable module ID', async () => {
    const root = await mkdtemp(join(tmpdir(), 'vector-preflight-')); temporaryRoots.push(root);
    await cp(modulesRoot, root, { recursive: true });
    const catalogFile = join(root, 'sdlc', 'module-catalog.json');
    const catalog = JSON.parse(await readFile(catalogFile, 'utf8')) as { moduleId: string };
    catalog.moduleId = 'other-module';
    await writeFile(catalogFile, `${JSON.stringify(catalog)}\n`);
    const candidate = await loaded();
    candidate.source.canonicalSourceLocation = join(root, 'sdlc');
    candidate.source.sourceLocation = join(root, 'sdlc');

    await expect(new ModuleDefinitionPreflight().assertInstallable(candidate as never)).rejects.toMatchObject({ details: { reason: 'definition preflight failed: MODULE_CATALOG_ID_MISMATCH' } });
  });
});