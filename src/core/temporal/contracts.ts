/** Closed, domain-neutral wire contracts for the proposed temporal command family. */
import type { AssertionActor } from '../assertions/contracts.js';
import { failure, success, type FailureEnvelope, type SuccessEnvelope } from '../output/envelopes.js';
import type { QualifiedRecordVersionRef } from '../relationships/references.js';

export const TEMPORAL_ERROR_CODES = [
  'TEMPORAL_SCOPE_INVALID', 'TEMPORAL_SEGMENT_NOT_FOUND', 'TEMPORAL_POLICY_REQUIRED',
  'TEMPORAL_NEVER_CARRY', 'TEMPORAL_REVALIDATION_REQUIRED', 'TEMPORAL_CORRECTION_CONFLICT',
  'TEMPORAL_PROJECTION_LAG', 'TEMPORAL_PROJECTION_MISMATCH', 'TEMPORAL_REVISION_CONFLICT',
  'TEMPORAL_VALID_TIME_INDETERMINATE', 'TEMPORAL_POLICY_PROVENANCE_INVALID',
  'TEMPORAL_ROUTE_UNAVAILABLE',
] as const;
export type TemporalErrorCode = (typeof TEMPORAL_ERROR_CODES)[number];
export const EXPLICIT_RELATIONSHIP_ACTION_KINDS = ['close', 'replace', 'revalidate', 'dispute'] as const;
export type ExplicitRelationshipActionKind = (typeof EXPLICIT_RELATIONSHIP_ACTION_KINDS)[number];
export const TEMPORAL_CONSISTENCIES = ['projection', 'canonical'] as const;
export type TemporalConsistency = (typeof TEMPORAL_CONSISTENCIES)[number];
export const TEMPORAL_DECISION_KINDS = ['preserve-old-only', 'close', 'continue-verified', 'continue-pending', 'recompute', 'replace'] as const;
export type TemporalDecisionKind = (typeof TEMPORAL_DECISION_KINDS)[number];

export interface TemporalWatermark { readonly namespace: string; readonly sourceSequence: string; readonly eventId?: string; }
export interface TemporalQueryScope { readonly validAt?: string; readonly recordedAt?: string; readonly consistency?: TemporalConsistency; readonly expectedWatermark?: TemporalWatermark; readonly includeIndeterminate?: boolean; }
export interface TemporalSegmentSelector { readonly segmentId: string; readonly revisionId?: string; }
export interface ExplicitRelationshipAction { readonly kind: ExplicitRelationshipActionKind; readonly segment: TemporalSegmentSelector; readonly reason?: string; readonly replacement?: { readonly source: QualifiedRecordVersionRef; readonly target: QualifiedRecordVersionRef; }; }
export interface TemporalPolicySource { readonly logicalId: string; readonly recordId: string; readonly version: number; readonly moduleId: string; readonly policyDigest: string; }
export interface TemporalTransitionDecision { readonly kind: TemporalDecisionKind; readonly segmentId: string; readonly reasonCode: string; readonly definition: TemporalPolicySource; }
export interface TemporalTransitionPlan { readonly base: QualifiedRecordVersionRef; readonly successor: QualifiedRecordVersionRef; readonly changedFields: readonly string[]; readonly decisions: readonly TemporalTransitionDecision[]; readonly projectionWork: readonly { readonly kind: string; readonly segmentId: string; }[]; readonly sourceWatermark: TemporalWatermark; }
export interface TemporalLifecycleEvent { readonly eventId: string; readonly kind: 'close' | 'supersede' | 'correct' | 'dispute' | 'transition'; readonly segment: TemporalSegmentSelector; readonly actor: AssertionActor; readonly correlationId?: string; }
export interface TemporalTransitionReceipt { readonly correlationId?: string; readonly affectedSegmentIds: readonly string[]; readonly affectedRevisionIds: readonly string[]; readonly policySources: readonly TemporalPolicySource[]; readonly validAt: string; readonly recordedAt: string; readonly sourceWatermark: TemporalWatermark; readonly projectionWatermark?: TemporalWatermark; }
export interface ProjectionVerificationReport { readonly namespace: string; readonly requestedWatermark?: TemporalWatermark; readonly canonicalWatermark: TemporalWatermark; readonly projectionWatermark: TemporalWatermark; readonly consistent: boolean; readonly missingSegmentIds: readonly string[]; readonly unexpectedSegmentIds: readonly string[]; readonly recovery: string; }
export interface TemporalError { readonly code: TemporalErrorCode; readonly message: string; readonly recovery?: string; }

/** Temporal adapters retain the project-wide structured output envelope. */
export function temporalSuccess<T>(action: string, result: T): SuccessEnvelope<T> { return success(action, result); }
export function temporalFailure(action: string, error: TemporalError): FailureEnvelope { return failure(action, { code: error.code, message: error.message, hint: error.recovery }); }
