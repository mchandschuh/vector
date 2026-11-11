/**
 * Release-control inventory required by P3-D9. A route is not temporal-enabled merely
 * because it can create a record version or governed relationship: it needs the complete
 * lifecycle transaction (record, segment, revision, event, and projection receipt).
 */
export type TemporalLifecycleRouteId =
  | 'record-update'
  | 'mutation-plan-record-composition'
  | 'governed-direct-relationship'
  | 'governed-assertion'
  | 'jsonl-temporal-replay'
  | 'relationship-definition-successor'
  | 'module-schema-successor'
  | 'schema-successor';

export interface TemporalLifecycleRoute {
  readonly id: TemporalLifecycleRouteId;
  readonly owner: 'core';
  readonly source: string;
  readonly disposition: 'fail-closed' | 'lifecycle-enabled';
  readonly lockOrder: readonly ['namespace', 'logical-record', 'incident-segment', 'projection'];
}

const LOCK_ORDER = ['namespace', 'logical-record', 'incident-segment', 'projection'] as const;

/** Record update is the first enabled route; every other successor route remains fail-closed. */
export const TEMPORAL_LIFECYCLE_ROUTE_INVENTORY: readonly TemporalLifecycleRoute[] = Object.freeze([
  { id: 'record-update', owner: 'core', source: 'src/core/storage/RecordService.ts', disposition: 'lifecycle-enabled', lockOrder: LOCK_ORDER },
  { id: 'mutation-plan-record-composition', owner: 'core', source: 'src/core/mutations/PostgresMutationPlanOperationExecutor.ts', disposition: 'fail-closed', lockOrder: LOCK_ORDER },
  { id: 'governed-direct-relationship', owner: 'core', source: 'src/core/relationships/RelationshipMutationCoordinator.ts', disposition: 'fail-closed', lockOrder: LOCK_ORDER },
  { id: 'governed-assertion', owner: 'core', source: 'src/core/assertions/RelationshipAssertionService.ts', disposition: 'fail-closed', lockOrder: LOCK_ORDER },
  { id: 'jsonl-temporal-replay', owner: 'core', source: 'src/core/storage/JsonlTransferService.ts', disposition: 'fail-closed', lockOrder: LOCK_ORDER },
  { id: 'relationship-definition-successor', owner: 'core', source: 'src/core/relationships/relationshipDefinitionService.ts', disposition: 'fail-closed', lockOrder: LOCK_ORDER },
  { id: 'module-schema-successor', owner: 'core', source: 'src/core/modules/PostgresModuleInstallationService.ts', disposition: 'fail-closed', lockOrder: LOCK_ORDER },
  { id: 'schema-successor', owner: 'core', source: 'src/core/schemas/SchemaService.ts', disposition: 'fail-closed', lockOrder: LOCK_ORDER },
]);