const finding = (ruleId, severity, code, message, affectedRefs, details) => ({
  ruleId,
  owner: 'module:sdlc',
  severity,
  code,
  reasonCode: code,
  message,
  affectedRefs,
  exactRefs: affectedRefs,
  queryBasis: details.queryBasis,
  proof: { kind: 'current-payload-query', queryBasis: details.queryBasis },
  recovery: 'Correct the source material and rerun the read-only audit; preserve the current immutable observation.',
  details,
});

const reference = (record) => `${record.logicalId}@${record.version ?? 'current'}`;
const textContainsSecret = (value) => /(?:password|secret|token|api[_-]?key)\s*[=:]/iu.test(value);
const containsSecret = (value) => {
  if (typeof value === 'string') return textContainsSecret(value);
  if (Array.isArray(value)) return value.some(containsSecret);
  if (!value || typeof value !== 'object') return false;
  return Object.entries(value).some(([key, child]) => /(?:password|secret|token|api[_-]?key)/iu.test(key) || containsSecret(child));
};
const state = (record) => record.payload?.applicability?.state ?? record.metadata?.applicability?.state ?? record.payload?.state ?? record.payload?.evidenceState;
const hasOutput = (payload) => ['artifactRefs', 'outputRefs', 'outputs'].some((key) => Array.isArray(payload[key]) && payload[key].length > 0) || Boolean(payload.output);

/**
 * Read-only current-payload rules. They intentionally report concerns instead of
 * adjudicating, rewriting, or inferring evidence. Each finding retains the exact
 * current record reference and a query basis suitable for an operator receipt.
 */
export const evidenceAuditProvider = {
  id: 'sdlc.evidence-audit',
  audit: async ({ records }) => records.flatMap((record) => {
    const payload = record.payload ?? {};
    const refs = [reference(record)];
    const issues = [];

    if (record.logicalType === 'evidence') {
      const availability = payload.artifact?.availability;
      const verification = payload.verification?.state;
      if (verification !== 'verified') issues.push(finding('sdlc.evidence.unverified', 'warning', 'EVIDENCE_NOT_VERIFIED', 'Evidence verification is not verified.', refs, { verification: verification ?? 'unverified', queryBasis: 'current evidence verification state' }));
      if (availability && availability !== 'available') issues.push(finding('sdlc.query.unavailable-material', 'warning', 'EVIDENCE_MATERIAL_UNAVAILABLE', 'Evidence material is unavailable but retained by exact identity.', refs, { availability, queryBasis: 'current evidence artifact availability' }));
      if (verification === 'verified' && availability && availability !== 'available') issues.push(finding('sdlc.evidence.applicability', 'error', 'VERIFIED_UNAVAILABLE_MATERIAL', 'Unavailable evidence material cannot be treated as eligible current proof.', refs, { availability, queryBasis: 'current evidence verification and availability state' }));
    }

    if (state(record) === 'stale') issues.push(finding('sdlc.evidence.stale', 'warning', 'EVIDENCE_STALE', 'Evidence is retained but no longer applies to the selected current scope.', refs, { state: 'stale', queryBasis: 'current payload or metadata applicability state' }));
    if (payload.conflict === true || payload.conflictingEvidence === true || record.metadata?.conflict === true) issues.push(finding('sdlc.evidence.conflict', 'warning', 'CONFLICTING_EVIDENCE', 'Concurrent supporting and contradicting evidence remains unresolved.', refs, { queryBasis: 'current payload or metadata conflict marker' }));
    if (record.logicalType === 'review' && (payload.invalidationState === 'invalidated' || payload.status === 'invalidated' || record.metadata?.audit?.invalidated === true)) issues.push(finding('sdlc.review.invalidated', 'warning', 'REVIEW_INVALIDATED', 'The preserved review no longer matches the selected current snapshot.', refs, { queryBasis: 'current review invalidation state or audit receipt' }));
    if ((record.logicalType === 'requirement' || record.logicalType === 'decision') && state(record) !== 'eligible') issues.push(finding('sdlc.trace.unsupported-claim', 'warning', 'CLAIM_WITHOUT_ELIGIBLE_EVIDENCE', 'Requirement or decision claim has no eligible evidence in its declared current state.', refs, { state: state(record) ?? 'unverifiable', queryBasis: 'current claim evidence state' }));
    if (record.logicalType === 'work-item' && ['complete', 'completed'].includes(String(payload.status)) && !hasOutput(payload)) issues.push(finding('sdlc.trace.work-output', 'warning', 'COMPLETED_WORK_WITHOUT_OUTPUT', 'Completed work has no identifiable artifact or output reference.', refs, { queryBasis: 'current completed work output references' }));
    if (record.logicalType === 'code-snapshot' && containsSecret(payload)) issues.push(finding('sdlc.capture.secret-redaction', 'error', 'SECRET_MATERIAL_RETAINED', 'Snapshot payload contains prohibited secret-bearing material.', refs, { queryBasis: 'current snapshot payload secret-token scan', redacted: true }));

    return issues;
  }),
};