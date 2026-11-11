import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getInstallableArtifactPaths, getInstallableDefinitions, readModuleCatalog } from '../../../src/core/schemas/ModuleCatalog.js';

const modulesRoot = join(process.cwd(), 'modules');

describe('ModuleCatalog', () => {
  it('selects the approved Phase 1, Phase 2, Phase 6, and Phase 7 SDLC slices', async () => {
    const catalog = await readModuleCatalog(join(modulesRoot, 'sdlc', 'module-catalog.json'));
    const selected = getInstallableDefinitions(catalog);

    expect(selected).toHaveLength(65);
    expect(selected).toEqual(expect.arrayContaining([
      expect.objectContaining({ logicalType: 'requirement', installStatus: 'phase-1-enabled' }),
      expect.objectContaining({ predicate: 'validates', installStatus: 'phase-1-enabled' }),
      expect.objectContaining({ logicalType: 'execution-run', installStatus: 'phase-2-enabled' }),
      expect.objectContaining({ logicalType: 'planning-issue', installStatus: 'phase-2-enabled' }),
      expect.objectContaining({ predicate: 'executes', installStatus: 'phase-2-enabled' }),
      expect.objectContaining({ logicalType: 'planned-commit', installStatus: 'phase-6-enabled' }),
      expect.objectContaining({ logicalType: 'traceability-map', installStatus: 'phase-7-enabled' }),
      expect.objectContaining({ logicalType: 'design-spec', installStatus: 'phase-9-enabled' }),
    ]));
    expect(selected).not.toEqual(expect.arrayContaining([expect.objectContaining({ logicalType: 'build' })]));
  });

  it('omits future-reserved artifacts while resolving all selected files', async () => {
    const artifacts = await getInstallableArtifactPaths(join(modulesRoot, 'sdlc', 'module-catalog.json'));
    expect(artifacts).toHaveLength(65);
    expect(artifacts.some((artifact) => artifact.endsWith('sdlc-record-execution-run.definition.json'))).toBe(true);
    expect(artifacts.some((artifact) => artifact.endsWith('sdlc-record-build.definition.json'))).toBe(false);
    expect(artifacts.some((artifact) => artifact.endsWith('sdlc-record-requirement.definition.json'))).toBe(true);
    expect(artifacts.some((artifact) => artifact.endsWith('sdlc-record-planned-commit.definition.json'))).toBe(true);
    expect(artifacts.some((artifact) => artifact.endsWith('sdlc-record-traceability-map.definition.json'))).toBe(true);
    expect(artifacts.some((artifact) => artifact.endsWith('sdlc-record-design-spec.definition.json'))).toBe(true);
  });

  it('keeps revisionOf as a non-installable core system policy', async () => {
    const catalog = await readModuleCatalog(join(modulesRoot, 'core', 'module-catalog.json'));
    expect(catalog.definitions).toEqual(expect.arrayContaining([expect.objectContaining({ predicate: 'revisionOf', installStatus: 'core-system' })]));
    expect(getInstallableDefinitions(catalog)).not.toEqual(expect.arrayContaining([expect.objectContaining({ predicate: 'revisionOf' })]));
  });
  it('selects a generic Phase 9 status without knowing an SDLC logical type', () => {
    const catalog = { formatVersion: 1, moduleId: 'portable', catalogVersion: '1', definitions: [{ artifact: 'portable.json', kind: 'record', installStatus: 'phase-9-enabled', logicalType: 'portable-design', supportStatement: 'Portable Phase 9 definition selected generically.', runtimePrerequisites: [] }] } as any;
    expect(getInstallableDefinitions(catalog)).toEqual(catalog.definitions);
  });
});