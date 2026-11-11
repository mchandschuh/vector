import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getInstallableDefinitions, readModuleCatalog } from '../../../../src/core/schemas/ModuleCatalog.js';

const modulesRoot = join(process.cwd(), 'modules');
const reservedTypes = ['execution-run', 'execution-result', 'review', 'evidence', 'code-snapshot', 'git-commit-projection', 'ref-observation', 'clarification-request'];

describe('SDLC Phase 2 promoted logical types', () => {
  it('selects contract-complete Phase 2 records while retaining incomplete vocabulary as reserved', async () => {
    const catalog = await readModuleCatalog(join(modulesRoot, 'sdlc', 'module-catalog.json'));
    const reserved = catalog.definitions.filter((entry) => entry.kind === 'record' && reservedTypes.includes(entry.logicalType ?? ''));
    const selectedTypes = getInstallableDefinitions(catalog).filter((entry) => entry.kind === 'record').map((entry) => entry.logicalType);

    expect(reserved.map((entry) => entry.logicalType).sort()).toEqual([...reservedTypes].sort());
    expect(reserved).toEqual(expect.arrayContaining(reservedTypes.map((logicalType) => expect.objectContaining({ logicalType, installStatus: 'phase-2-enabled' }))));
    expect(selectedTypes).toEqual(expect.arrayContaining(reservedTypes));
    expect(catalog.definitions).toEqual(expect.arrayContaining([expect.objectContaining({ logicalType: 'build', installStatus: 'future-reserved' })]));
    expect(catalog.definitions).toEqual(expect.arrayContaining([expect.objectContaining({ logicalType: 'component', installStatus: 'phase-1-enabled' })]));
    expect(catalog.definitions).toEqual(expect.arrayContaining([
      expect.objectContaining({ logicalType: 'release', installStatus: 'future-reserved' }),
      expect.objectContaining({ logicalType: 'deployment', installStatus: 'future-reserved' }),
    ]));
  });

  it('documents promotion, generic compatibility, and no retroactive reclassification', async () => {
    const catalogDecision = await readFile(join(modulesRoot, '..', '.docs', 'workflows', 'sdlc', 'phases', '01', 'relationship-catalog.md'), 'utf8');
    const recordReference = await readFile(join(modulesRoot, '..', '.docs', 'workflows', 'sdlc', 'phases', '01', 'schemas', 'sdlc', 'record-schemas.md'), 'utf8');

    for (const logicalType of reservedTypes) {
      expect(recordReference).toContain(`\`${logicalType}\``);
    }
    expect(recordReference).toContain('never upgraded automatically');
  });

  it('defines conversion, quarantine, and left-generic outcomes without an implicit migration', async () => {
    const contracts = await readFile(join(modulesRoot, '..', '.docs', 'workflows', 'sdlc', 'phases', '02', 'schemas', 'README.md'), 'utf8');
    expect(contracts).toContain('operator-selected migration plan');
    expect(contracts).toContain('`convertible`');
    expect(contracts).toContain('`quarantined`');
    expect(contracts).toContain('`left-generic`');
    expect(contracts).toContain('never inferred as asserted evidence');
    expect(contracts).toContain('sdlc migration classify');
  });
});