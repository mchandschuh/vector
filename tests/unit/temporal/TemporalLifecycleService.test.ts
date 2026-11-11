import { describe, expect, it } from 'vitest';
import { TemporalLifecycleService, TemporalLifecycleUnavailableError, TemporalNeverCarryError } from '../../../src/core/temporal/TemporalLifecycleService.js';
import { TEMPORAL_LIFECYCLE_ROUTE_INVENTORY } from '../../../src/core/temporal/TemporalLifecycleRouteInventory.js';

describe('TemporalLifecycleService', () => {
  it('keeps route inventory core-owned with the canonical lock order and only record-update lifecycle-enabled', () => {
    expect(TEMPORAL_LIFECYCLE_ROUTE_INVENTORY).toHaveLength(8);
    expect(TEMPORAL_LIFECYCLE_ROUTE_INVENTORY.every((route) => route.owner === 'core')).toBe(true);
    expect(TEMPORAL_LIFECYCLE_ROUTE_INVENTORY.every((route) => route.lockOrder.join(',') === 'namespace,logical-record,incident-segment,projection')).toBe(true);
    expect(TEMPORAL_LIFECYCLE_ROUTE_INVENTORY.filter((route) => route.disposition === 'lifecycle-enabled').map((route) => route.id)).toEqual(['record-update']);
    expect(TEMPORAL_LIFECYCLE_ROUTE_INVENTORY.filter((route) => route.id !== 'record-update').every((route) => route.disposition === 'fail-closed')).toBe(true);
  });

  it('rejects automatic never carry before an unavailable-route error', () => {
    expect(() => new TemporalLifecycleService().assertTransitionAllowed({ route: 'record-update', kind: 'automatic-carry', carryPolicy: 'never' })).toThrow(TemporalNeverCarryError);
  });

  it('rejects all other temporal requests while no route owns the complete lifecycle transaction', () => {
    expect(() => new TemporalLifecycleService().assertTransitionAllowed({ route: 'record-update', kind: 'automatic-carry', carryPolicy: 'always' })).toThrow(TemporalLifecycleUnavailableError);
  });
});