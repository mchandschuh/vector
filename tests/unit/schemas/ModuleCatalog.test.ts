import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getInstallableDefinitions, readModuleCatalog } from '../../../src/core/schemas/ModuleCatalog.js';

const coreRoot = join(process.cwd(), 'modules', 'core');

describe('ModuleCatalog', () => {
  it('keeps revisionOf as a non-installable core system policy', async () => {
    const catalog = await readModuleCatalog(join(coreRoot, 'module-catalog.json'));
    expect(catalog.definitions).toEqual(expect.arrayContaining([expect.objectContaining({ predicate: 'revisionOf', installStatus: 'core-system' })]));
    expect(getInstallableDefinitions(catalog)).not.toEqual(expect.arrayContaining([expect.objectContaining({ predicate: 'revisionOf' })]));
  });
  it('omits future-reserved definitions from installation selection', () => {
    const entry = (logicalType: string, installStatus: string) => ({ artifact: `${logicalType}.json`, kind: 'record', installStatus, logicalType, supportStatement: 'Synthetic catalog entry.', runtimePrerequisites: [] });
    const catalog = { formatVersion: 1, moduleId: 'sample', catalogVersion: '1', definitions: [entry('item', 'phase-1-enabled'), entry('reserved-item', 'future-reserved')] } as any;
    expect(getInstallableDefinitions(catalog).map((definition) => definition.logicalType)).toEqual(['item']);
  });
  it('selects a generic Phase 9 status without knowing a domain logical type', () => {
    const catalog = { formatVersion: 1, moduleId: 'portable', catalogVersion: '1', definitions: [{ artifact: 'portable.json', kind: 'record', installStatus: 'phase-9-enabled', logicalType: 'portable-design', supportStatement: 'Portable Phase 9 definition selected generically.', runtimePrerequisites: [] }] } as any;
    expect(getInstallableDefinitions(catalog)).toEqual(catalog.definitions);
  });
});