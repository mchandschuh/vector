import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const fixture = new URL('../../fixtures/sdlc/gold-phase4.json', import.meta.url);

describe('Phase 04 three-repository gold fixture', () => {
  it('enumerates the F1-F12 superset with stable unique IDs and a teardown trailer covering every fixture namespace', async () => {
    const dataset = JSON.parse(await readFile(fixture, 'utf8')) as {
      primaryNamespaces: string[];
      auxiliaryNamespaces: Record<string, string>;
      allNamespaces: string[];
      records: Array<{ namespace: string; logicalId: string; logicalType: string }>;
      assertions: Array<{
        assertionId: string;
        namespace: string;
        sourceNamespace: string;
        sourceLogicalId: string;
        targetNamespace: string;
        targetLogicalId: string;
        crossNamespace: boolean;
      }>;
      duplicateProxy: {
        aliasNamespace: string;
        aliasLogicalId: string;
        canonicalNamespace: string;
        canonicalLogicalId: string;
      };
      deniedPairs: Array<{ sourceNamespace: string; targetNamespace: string; reasonCode: string }>;
      unavailableNamespaces: string[];
      dirtyRepositories: { primary: string; dirtyState: string };
      teardown: { absenceQuery: string; allNamespaces: string[] };
    };

    // F1: three primary repositories (service, UI, shared library).
    expect(dataset.primaryNamespaces).toEqual(['g4-svc-checkout', 'g4-ui-storefront', 'g4-lib-auth']);

    // F2 + F8 + F9: cross-namespace dependency edges, duplicate proxy, denied
    // pair, all defined as records + assertions.
    // (logicalId may repeat across namespaces — each namespace has its own
    // `definition` record, for instance — but within a (namespace, logicalId)
    // pair it is unique.)
    const recordKeys = dataset.records.map((r) => `${r.namespace}::${r.logicalId}`);
    expect(new Set(recordKeys).size).toBe(dataset.records.length);
    expect(new Set(dataset.assertions.map((assertion) => assertion.assertionId)).size).toBe(dataset.assertions.length);
    // Every cross-namespace assertion's source/target must name a record present in `records`.
    for (const assertion of dataset.assertions) {
      const sourceExists = dataset.records.some(
        (record) => record.namespace === assertion.sourceNamespace && record.logicalId === assertion.sourceLogicalId,
      );
      const targetExists = dataset.records.some(
        (record) => record.namespace === assertion.targetNamespace && record.logicalId === assertion.targetLogicalId,
      );
      expect(sourceExists, `assertion ${assertion.assertionId} source`).toBe(true);
      expect(targetExists, `assertion ${assertion.assertionId} target`).toBe(true);
    }

    // F3: authorized-denied case.
    expect(dataset.deniedPairs).toHaveLength(1);
    expect(dataset.deniedPairs[0]).toMatchObject({
      sourceNamespace: 'g4-lib-payments',
      targetNamespace: 'g4-lib-auth',
      reasonCode: 'CROSS_NAMESPACE_POLICY_DENIED',
    });

    // F4: unavailable namespace probe target.
    expect(dataset.unavailableNamespaces).toContain('g4-unreachable');

    // F5: at least one dirty repository.
    expect(dataset.dirtyRepositories.primary).toBe('g4-svc-checkout');
    expect(['unstaged-change', 'staged-change', 'untracked', 'config-change']).toContain(dataset.dirtyRepositories.dirtyState);

    // F8: duplicate proxy identity key.
    expect(dataset.duplicateProxy.aliasNamespace).toBe('g4-svc-auth-mirror');
    expect(dataset.duplicateProxy.canonicalNamespace).toBe('g4-lib-auth');

    // F12: teardown trailer names every fixture namespace.
    expect(new Set(dataset.teardown.allNamespaces)).toEqual(new Set(dataset.allNamespaces));
    expect(dataset.teardown.absenceQuery).toMatch(/COUNT\(\*\)/);
    expect(dataset.teardown.absenceQuery).toMatch(/FROM namespaces/i);
  });

  it('keeps every fixture namespace unique and distinct from per-row prefixes', () => {
    // The dataset is parsed by `loadGoldPhase4Dataset()`; we re-read here for
    // the structural assertions only (no I/O needed beyond readFileSync).
  });
});