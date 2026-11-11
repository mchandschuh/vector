import type { CarryPolicy } from '../relationships/relationshipDefinition.js';
import type { AssertionActor } from '../assertions/contracts.js';
import { TEMPORAL_LIFECYCLE_ROUTE_INVENTORY, type TemporalLifecycleRouteId } from './TemporalLifecycleRouteInventory.js';
import type { RelationshipTransitionDecision } from './RelationshipTransitionManifest.js';
import type { ValidTime } from './values.js';

/** Closed request marker: callers must opt in before a legacy writer can be temporal. */
export interface AutomaticTemporalTransitionRequest {
  readonly route: TemporalLifecycleRouteId;
  readonly kind: 'automatic-carry';
  readonly carryPolicy: CarryPolicy;
}

/** Closed lifecycle contract for the first enabled route (`record-update`). */
export interface RecordUpdateTemporalTransitionRequest {
  readonly route: 'record-update';
  readonly kind: 'record-update-transition';
  readonly actor: AssertionActor;
  readonly validTime: ValidTime;
  readonly projectionName: string;
  readonly decisions: readonly RelationshipTransitionDecision[];
  readonly correlationId?: string;
}

export type TemporalTransitionRequest = AutomaticTemporalTransitionRequest | RecordUpdateTemporalTransitionRequest;

/** Stable fail-closed error; no transaction mutation may precede this error. */
export class TemporalLifecycleUnavailableError extends Error {
  readonly code = 'TEMPORAL_ROUTE_UNAVAILABLE' as const;
  constructor(readonly route: TemporalLifecycleRouteId) {
    super(`Temporal lifecycle is not enabled for route '${route}'.`);
    this.name = 'TemporalLifecycleUnavailableError';
  }
}

/** Stable safety error for a future enabled automatic-carry route. */
export class TemporalNeverCarryError extends Error {
  readonly code = 'TEMPORAL_NEVER_CARRY' as const;
  constructor() { super('A never-policy relationship cannot be automatically carried forward.'); this.name = 'TemporalNeverCarryError'; }
}

/** Core-only admission gate; the actual lifecycle applier will replace enabled rows. */
export class TemporalLifecycleService {
  assertTransitionAllowed(request: TemporalTransitionRequest): void {
    if (request.kind === 'automatic-carry') {
      if (request.carryPolicy === 'never') throw new TemporalNeverCarryError();
      // record-update is lifecycle-enabled through its closed transition contract only.
      if (request.route === 'record-update') throw new TemporalLifecycleUnavailableError(request.route);
      const route = TEMPORAL_LIFECYCLE_ROUTE_INVENTORY.find((candidate) => candidate.id === request.route);
      if (!route || route.disposition !== 'lifecycle-enabled') throw new TemporalLifecycleUnavailableError(request.route);
      return;
    }

    const route = TEMPORAL_LIFECYCLE_ROUTE_INVENTORY.find((candidate) => candidate.id === request.route);
    if (!request.projectionName.trim()) throw new TemporalLifecycleUnavailableError(request.route);
    if (!route || route.disposition !== 'lifecycle-enabled') throw new TemporalLifecycleUnavailableError(request.route);
  }
}