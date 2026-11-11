import type { CarryPolicy } from '../relationships/relationshipDefinition.js';
export type CarryAction = 'close' | 'replace' | 'revalidate' | 'dispute';
export interface CapturedCarryPolicy { readonly carryPolicy: CarryPolicy; readonly definitionRecordId: string; readonly policyDigest: string; }
export interface CarryClassificationInput { readonly segmentId: string; readonly policy: CapturedCarryPolicy; readonly dependencyAffected?: boolean; readonly invalidated?: boolean; readonly action?: CarryAction; }
export type CarryDecisionKind = 'preserve-old-only' | 'close' | 'continue-verified' | 'continue-pending' | 'recompute' | 'replace';
export interface CarryDecision { readonly segmentId: string; readonly kind: CarryDecisionKind; readonly reasonCode: string; readonly policy: CapturedCarryPolicy; readonly projectionWork?: readonly { readonly kind: 'recompute'; readonly segmentId: string; }[]; }
export class CarryPolicyEngine {
  classify(input: CarryClassificationInput): CarryDecision {
    const { segmentId, policy } = input;
    if (!policy.definitionRecordId || !policy.policyDigest) throw new Error('Captured policy provenance is required.');
    if (input.action === 'close' || input.action === 'dispute') return this.decision(segmentId, input.action === 'close' ? 'close' : 'preserve-old-only', `CARRY_EXPLICIT_${input.action.toUpperCase()}`, policy);
    if (input.action === 'replace') return this.decision(segmentId, 'replace', 'CARRY_EXPLICIT_REPLACE', policy);
    switch (policy.carryPolicy) {
      case 'always': return this.decision(segmentId, 'continue-verified', 'CARRY_ALWAYS', policy);
      case 'untilInvalidated': return input.invalidated || input.dependencyAffected !== false ? this.decision(segmentId, 'close', input.invalidated ? 'CARRY_UNTIL_INVALIDATED_EXPLICIT' : 'CARRY_UNTIL_INVALIDATED_DEPENDENCY_CHANGED', policy) : this.decision(segmentId, 'continue-verified', 'CARRY_UNTIL_INVALIDATED_UNCHANGED', policy);
      case 'revalidate': return input.action === 'revalidate' ? this.decision(segmentId, 'continue-verified', 'CARRY_REVALIDATE_AUTHORIZED', policy) : this.decision(segmentId, 'continue-pending', input.dependencyAffected === false ? 'CARRY_REVALIDATE_REQUIRED' : 'CARRY_REVALIDATE_DEPENDENCY_CHANGED', policy);
      case 'recompute': return { ...this.decision(segmentId, 'recompute', 'CARRY_RECOMPUTE_REQUIRED', policy), projectionWork: [{ kind: 'recompute', segmentId }] };
      case 'never': return this.decision(segmentId, 'preserve-old-only', 'CARRY_NEVER_EXACT_SCOPE', policy);
    }
  }
  private decision(segmentId: string, kind: CarryDecisionKind, reasonCode: string, policy: CapturedCarryPolicy): CarryDecision { return { segmentId, kind, reasonCode, policy }; }
}
