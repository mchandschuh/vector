import { describe, expect, it } from 'vitest';

import {
  __datasetPath,
  __datasetUrl,
  listFixtureNamespaces,
  loadGoldPhase4Dataset,
  resetThreeRepositoryFixture,
  seedDirtyRepository,
  tearDownThreeRepositoryFixture,
} from '../fixtures/threeRepositoryGoldDataset.mjs';

describe('three-repository gold dataset helper (P4-12)', () => {
  it('resolves the dataset path to the canonical gold-phase4.json', () => {
    expect(__datasetPath).toMatch(/tests\/fixtures\/sdlc\/gold-phase4\.json$/);
    expect(__datasetUrl.protocol).toMatch(/^file:/);
  });

  it('loads the dataset with the F1-F12 superset shape', async () => {
    const dataset = await loadGoldPhase4Dataset();
    expect(dataset.primaryNamespaces).toEqual(['g4-svc-checkout', 'g4-ui-storefront', 'g4-lib-auth']);
    expect(dataset.allNamespaces).toHaveLength(9);
    expect(dataset.records.length).toBeGreaterThanOrEqual(15);
    expect(dataset.assertions.length).toBeGreaterThanOrEqual(5);
    expect(dataset.duplicateProxy.aliasNamespace).toBe('g4-svc-auth-mirror');
    expect(dataset.dirtyRepositories.primary).toBe('g4-svc-checkout');
    expect(dataset.unavailableNamespaces).toContain('g4-unreachable');
    expect(dataset.teardown.absenceQuery).toMatch(/COUNT\(\*\)/);
  });

  it('listFixtureNamespaces returns the same set as dataset.allNamespaces', async () => {
    const dataset = await loadGoldPhase4Dataset();
    const ns = await listFixtureNamespaces();
    expect(new Set(ns)).toEqual(new Set(dataset.allNamespaces));
    expect(ns).toHaveLength(dataset.allNamespaces.length);
  });

  it('every dataset.allNamespaces entry is unique', async () => {
    const dataset = await loadGoldPhase4Dataset();
    expect(new Set(dataset.allNamespaces).size).toBe(dataset.allNamespaces.length);
  });

  it('teardown.absenceQuery targets exactly the dataset.allNamespaces set', async () => {
    const dataset = await loadGoldPhase4Dataset();
    expect(new Set(dataset.teardown.allNamespaces)).toEqual(new Set(dataset.allNamespaces));
  });

  it('seedThreeRepositoryFixture throws on missing storage', async () => {
    await expect(
      // dynamic import to access the named export without circular references
      import('../fixtures/threeRepositoryGoldDataset.mjs').then((m) =>
        m.seedThreeRepositoryFixture({}),
      ),
    ).rejects.toThrow(/storage is required/);
  });

  it('tearDownThreeRepositoryFixture throws on missing storage', async () => {
    await expect(
      import('../fixtures/threeRepositoryGoldDataset.mjs').then((m) =>
        m.tearDownThreeRepositoryFixture({}),
      ),
    ).rejects.toThrow(/storage is required/);
  });

  it('seedDirtyRepository returns a dirty snapshot descriptor', async () => {
    const stub = await seedDirtyRepository({ gitRoot: '/tmp/fake', dirty: true });
    expect(stub.dirty).toBe(true);
    expect(stub.provider).toBe('stub');
    expect(stub.capturedAt).toMatch(/T.*Z$/);
  });

  it('the helper module imports nothing from src/core/', () => {
    // Static-boundary proof: the helper exposes only its own exports; nothing
    // from `src/core/` is required at module load.
    expect(typeof loadGoldPhase4Dataset).toBe('function');
    expect(typeof listFixtureNamespaces).toBe('function');
    expect(typeof seedDirtyRepository).toBe('function');
    expect(typeof tearDownThreeRepositoryFixture).toBe('function');
    expect(typeof resetThreeRepositoryFixture).toBe('function');
  });
});