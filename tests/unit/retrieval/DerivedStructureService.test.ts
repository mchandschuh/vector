import { describe, expect, it } from 'vitest';

import { DerivedStructureService } from '../../../src/core/retrieval/DerivedStructureService.js';

describe('DerivedStructureService', () => {
  it('replaces the same namespace/kind/key cache entry and sorts source identities', () => {
    const service = new DerivedStructureService();
    service.refresh({ namespace: 'work', kind: 'impact-index', key: 'auth-sdk', content: { count: 1 }, sourceIds: ['b', 'a'], algorithmVersion: 'v1', refreshedAt: 'first' });
    service.refresh({ namespace: 'work', kind: 'impact-index', key: 'auth-sdk', content: { count: 2 }, sourceIds: ['c', 'a', 'c'], algorithmVersion: 'v1', refreshedAt: 'second' });

    expect(service.list('work', 'impact-index')).toEqual([{
      namespace: 'work', kind: 'impact-index', key: 'auth-sdk', content: { count: 2 },
      sourceIds: ['a', 'c'], algorithmVersion: 'v1', refreshedAt: 'second',
    }]);
  });

  it('rejects incomplete cache identity before adding an entry', () => {
    const service = new DerivedStructureService();
    expect(() => service.refresh({ namespace: 'work', kind: '', key: 'key', content: {}, sourceIds: ['source'], algorithmVersion: 'v1', refreshedAt: 'now' })).toThrow('namespace, kind, key');
    expect(service.list('work')).toEqual([]);
  });
  it('tombstones every cached structure sourced from a deleted record', () => {
    const service = new DerivedStructureService();
    service.refresh({ namespace: 'work', kind: 'bundle', key: 'a', content: {}, sourceIds: ['deleted', 'safe'], algorithmVersion: 'v1', refreshedAt: 'now' });
    service.refresh({ namespace: 'work', kind: 'bundle', key: 'b', content: {}, sourceIds: ['safe'], algorithmVersion: 'v1', refreshedAt: 'now' });
    expect(service.tombstoneSource('deleted')).toBe(1);
    expect(service.list('work').map((entry) => entry.key)).toEqual(['b']);
  });
});