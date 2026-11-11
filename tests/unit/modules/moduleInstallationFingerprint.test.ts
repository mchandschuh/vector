import { describe, expect, it } from 'vitest';
import { moduleInstallationFingerprint } from '../../../src/core/modules/moduleInstallationFingerprint.js';
import type { LoadedModule } from '../../../src/core/modules/moduleLoader.js';

function loaded(overrides: Partial<LoadedModule> = {}): LoadedModule {
  return {
    module: { apiVersion: 1, id: 'demo', version: '1.0.0', describe: 'demo', commands: [], schemas: [{ logicalId: 'schema_demo', targetLogicalType: 'demo', title: 'Demo', summary: 'Demo schema', content: 'Demo schema content', jsonSchema: { properties: { z: { type: 'string' }, a: { type: 'number' } }, type: 'object' }, artifactPath: 'schemas/demo.json', moduleId: 'demo', moduleVersion: '1.0.0', metadata: { z: true, a: false } }], relationshipDefinitions: [{ artifactPath: 'relationships/demo.json', definition: { logicalId: 'definition_demo', predicate: 'demo', category: 'logical', ownerModuleId: 'demo', ownerModuleVersion: '1.0.0', storageMode: 'direct' } }] },
    source: { moduleId: 'demo', moduleVersion: '1.0.0', sourceKind: 'local-path', sourceLocation: '/source', canonicalSourceLocation: '/canonical', entrypoint: 'index.mjs', sourceIntegrity: 'sha256:one', apiVersion: 1, verifiedAt: 'first', discovery: 'bootstrap-configured' },
    ...overrides,
  };
}

describe('moduleInstallationFingerprint', () => {
  it('is stable across object-key order and volatile verification metadata', () => {
    const first = loaded();
    const second = loaded({ source: { ...first.source, verifiedAt: 'later', discovery: 'persisted-installation' } });
    expect(moduleInstallationFingerprint(first, { z: true, a: { b: 1 } })).toBe(moduleInstallationFingerprint(second, { a: { b: 1 }, z: true }));
  });

  it.each([
    ['source integrity', (value: LoadedModule) => ({ ...value, source: { ...value.source, sourceIntegrity: 'sha256:two' } })],
    ['schema contribution', (value: LoadedModule) => ({ ...value, module: { ...value.module, schemas: [{ ...value.module.schemas[0], jsonSchema: { type: 'string' } }] } })],
    ['relationship definition', (value: LoadedModule) => ({ ...value, module: { ...value.module, relationshipDefinitions: [{ ...value.module.relationshipDefinitions[0], definition: { ...value.module.relationshipDefinitions[0].definition, semanticFamily: 'changed' } }] } })],
  ])('changes when %s changes', (_label, change) => {
    const first = loaded();
    expect(moduleInstallationFingerprint(first, {})).not.toBe(moduleInstallationFingerprint(change(first), {}));
  });

  it('includes operator installation configuration', () => {
    const value = loaded();
    expect(moduleInstallationFingerprint(value, { mode: 'safe' })).not.toBe(moduleInstallationFingerprint(value, { mode: 'fast' }));
  });
});