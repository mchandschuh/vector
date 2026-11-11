import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getInstallableDefinitions, readModuleCatalog } from '../../../../src/core/schemas/ModuleCatalog.js';

const modulesRoot = join(process.cwd(), 'modules');
const registeredButNotEnforced = ['addresses', 'constrains', 'contains', 'decomposes', 'dependsOn', 'exposes', 'implements', 'owns', 'persists', 'publishes', 'realizes', 'references', 'requires', 'subscribesTo', 'validates'];
const phaseTwoEnabled = ['clarifies', 'committedIn', 'contradicts', 'derivedFrom', 'evidencedBy', 'executedAgainst', 'executes', 'invalidatedBy', 'justifiedBy', 'modifies', 'produces', 'resolvedBy', 'reviewOf', 'supersedes', 'supports'];
const futureReserved = ['branchedFrom', 'causes', 'claimsToFulfill', 'contributesTo', 'deployedAs', 'mergedInto', 'satisfies', 'similarTo', 'tracks'];

describe('SDLC Phase 1 vocabulary boundary', () => {
  it('classifies the report vocabulary without presenting static artifacts as enforced runtime semantics', async () => {
    const sdlcCatalog = await readModuleCatalog(join(modulesRoot, 'sdlc', 'module-catalog.json'));
    const phaseOne = getInstallableDefinitions(sdlcCatalog)
      .filter((entry) => entry.kind === 'relationship')
      .filter((entry) => entry.installStatus === 'phase-1-enabled')
      .map((entry) => entry.predicate)
      .sort();
    const phaseTwo = getInstallableDefinitions(sdlcCatalog)
      .filter((entry) => entry.kind === 'relationship')
      .filter((entry) => entry.installStatus === 'phase-2-enabled')
      .map((entry) => entry.predicate)
      .sort();
    const reserved = sdlcCatalog.definitions
      .filter((entry) => entry.kind === 'relationship' && entry.installStatus === 'future-reserved')
      .map((entry) => entry.predicate);

    expect(phaseOne).toEqual([...registeredButNotEnforced].sort());
    expect(phaseTwo).toEqual([...phaseTwoEnabled].sort());
    expect(reserved).toEqual(expect.arrayContaining(futureReserved));
    expect([...phaseOne, ...phaseTwo]).not.toEqual(expect.arrayContaining(futureReserved));

    const coreCatalog = await readModuleCatalog(join(modulesRoot, 'core', 'module-catalog.json'));
    expect(coreCatalog.definitions).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'relationship', predicate: 'revisionOf', installStatus: 'core-system' }),
    ]));
  });

  it('publishes the exact status decision and the no-semantic-completeness guard', async () => {
    const decision = await readFile(join(modulesRoot, '..', '.docs', 'workflows', 'sdlc', 'phases', '01', 'relationship-catalog.md'), 'utf8');

    for (const predicate of ['contains', 'decomposes', 'addresses', 'requires', 'dependsOn', 'constrains', 'justifiedBy', 'implements', 'validates', 'revisionOf', 'supersedes', 'references']) {
      expect(decision).toContain(`\`${predicate}\``);
    }
    expect(decision).toContain('registered-but-not-enforced');
    expect(decision).toMatch(/must\s+\*\*not be\s+presented as semantically complete\*\*/);
  });
});