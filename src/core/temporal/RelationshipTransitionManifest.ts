import type { CarryPolicy } from '../relationships/relationshipDefinition.js';

export const RELATIONSHIP_TRANSITION_ACTIONS = ['carry', 're-specify', 'do-not-carry', 'queue-recompute'] as const;
export type RelationshipTransitionAction = (typeof RELATIONSHIP_TRANSITION_ACTIONS)[number];

export interface RelationshipTransitionDecision {
  /** Stable conceptual relationship identity selected by the operator. */
  readonly logicalRelationshipId: string;
  /** Immutable physical relationship version observed under lifecycle locks. */
  readonly expectedRelationshipId: string;
  readonly expectedSegmentId: string;
  readonly expectedEffectivePolicyDigest: string;
  readonly action: RelationshipTransitionAction;
  readonly reason?: string;
  readonly reSpecification?: { readonly reason?: string; readonly metadata?: Readonly<Record<string, unknown>> };
}

/** An immutable incident relationship/segment snapshot obtained after lifecycle locks. */
export interface IncidentRelationshipSegment {
  readonly logicalRelationshipId: string;
  readonly relationshipId: string;
  readonly segmentId: string;
  readonly effectivePolicy: CarryPolicy;
  readonly effectivePolicyDigest: string;
  readonly dependencyInvalidated?: boolean;
}

export class RelationshipTransitionManifestError extends Error {
  readonly code = 'TEMPORAL_RELATIONSHIP_MANIFEST_INVALID' as const;
  constructor(readonly reason: 'missing' | 'duplicate' | 'unknown' | 'stale' | 'action', message: string) { super(message); this.name = 'RelationshipTransitionManifestError'; }
}

/** Validates complete, exact, post-lock transition intent without persistence dependencies. */
export function validateRelationshipTransitionManifest(incidents: readonly IncidentRelationshipSegment[], decisions: readonly RelationshipTransitionDecision[]): readonly RelationshipTransitionDecision[] {
  const incidentByLogicalRelationshipId = new Map(incidents.map((incident) => [incident.logicalRelationshipId, incident]));
  const decisionByLogicalRelationshipId = new Map<string, RelationshipTransitionDecision>();
  for (const decision of decisions) {
    if (decisionByLogicalRelationshipId.has(decision.logicalRelationshipId)) throw new RelationshipTransitionManifestError('duplicate', `Logical relationship '${decision.logicalRelationshipId}' has multiple transition decisions.`);
    const incident = incidentByLogicalRelationshipId.get(decision.logicalRelationshipId);
    if (!incident) throw new RelationshipTransitionManifestError('unknown', `Logical relationship '${decision.logicalRelationshipId}' is not incident to this record version.`);
    if (incident.relationshipId !== decision.expectedRelationshipId || incident.segmentId !== decision.expectedSegmentId || incident.effectivePolicyDigest !== decision.expectedEffectivePolicyDigest) throw new RelationshipTransitionManifestError('stale', `Logical relationship '${decision.logicalRelationshipId}' no longer matches its captured relationship version, segment, or policy.`);
    assertActionAllowed(incident, decision);
    decisionByLogicalRelationshipId.set(decision.logicalRelationshipId, decision);
  }
  for (const incident of incidents) if (!decisionByLogicalRelationshipId.has(incident.logicalRelationshipId)) throw new RelationshipTransitionManifestError('missing', `Logical relationship '${incident.logicalRelationshipId}' requires an explicit transition decision.`);
  return incidents.map((incident) => decisionByLogicalRelationshipId.get(incident.logicalRelationshipId)!);
}

function assertActionAllowed(incident: IncidentRelationshipSegment, decision: RelationshipTransitionDecision): void {
  const required = incident.effectivePolicy === 'always' ? 'carry'
    : incident.effectivePolicy === 'untilInvalidated' ? (incident.dependencyInvalidated ? 'do-not-carry' : 'carry')
      : undefined;
  const allowed = required ? [required] : incident.effectivePolicy === 'revalidate' ? ['re-specify', 'do-not-carry'] : incident.effectivePolicy === 'recompute' ? ['queue-recompute', 'do-not-carry'] : ['do-not-carry'];
  if (!allowed.includes(decision.action)) throw new RelationshipTransitionManifestError('action', `Policy '${incident.effectivePolicy}' requires ${allowed.join(' or ')} for relationship '${incident.relationshipId}'.`);
  if (decision.action === 're-specify' && !decision.reSpecification) throw new RelationshipTransitionManifestError('action', `Relationship '${incident.relationshipId}' requires an explicit re-specification.`);
  if (decision.action === 'do-not-carry' && !decision.reason) throw new RelationshipTransitionManifestError('action', `Relationship '${incident.relationshipId}' requires a non-carry reason.`);
}