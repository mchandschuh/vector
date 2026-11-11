import type { RelationshipAssertion } from '../assertions/contracts.js';
import type { RecordVersion } from '../storage/RecordService.js';

export const EVIDENCE_APPLICABILITY_STATES = ['eligible', 'associated', 'stale', 'inapplicable', 'unverifiable'] as const;
export type EvidenceApplicabilityState = (typeof EVIDENCE_APPLICABILITY_STATES)[number];
export interface EvidenceApplicabilityReason { readonly code: string; readonly message: string; readonly refs: readonly string[]; }
export interface EvidenceApplicabilityRequest { readonly assertion: RelationshipAssertion; readonly evidence: readonly RecordVersion[]; readonly snapshot?: RecordVersion; readonly currentSubjects: readonly RecordVersion[]; }
export interface EvidenceApplicabilityDecision { readonly state: EvidenceApplicabilityState; readonly reasons: readonly EvidenceApplicabilityReason[]; readonly evaluatedBy: { readonly moduleId: string; readonly moduleVersion: string; readonly policyId: string; }; }
/** A domain module owns semantics but not provider selection, result normalization, or command wiring. */
export interface EvidenceApplicabilityProvider { readonly policyId: string; evaluate(request: EvidenceApplicabilityRequest): Promise<EvidenceApplicabilityDecision>; }