const finding = (ruleId, severity, code, message, record, queryBasis, details = {}) => {
  const exactRef = `${record.logicalId}@${record.version ?? 'current'}`;
  return {
    ruleId,
    owner: 'module:sdlc',
    severity,
    code,
    reasonCode: code,
    message,
    affectedRefs: [exactRef],
    exactRefs: [exactRef],
    queryBasis,
    proof: { kind: 'current-payload-query', queryBasis },
    recovery: 'Correct the source observation, preserve immutable history, and rerun the read-only audit.',
    details: { ...details, queryBasis },
  };
};

const digest = (value) => value && typeof value === 'object' && value.algorithm && typeof value.value === 'string' && value.value.length > 0;
const invalidSnapshot = (payload) => !digest(payload.canonicalDigest) || !Array.isArray(payload.components) || payload.components.length === 0 || payload.components.some((component) => !component?.kind || !digest(component.digest));
const invalidGitIdentity = (payload) => !payload.repository?.system || !payload.repository?.externalId || !['sha1', 'sha256'].includes(payload.objectFormat) || !/^[a-f0-9]{40,64}$/iu.test(payload.oid ?? '');
const declaredFailure = (payload, field) => payload?.audit?.[field] === false;

/**
 * Module-owned Phase 2 audit rules for durable observations whose invariants are
 * not meaningful to the generic audit orchestrator.  Some rules use explicit
 * retained operator attestations (`metadata.audit`) because absence of a fact
 * is never silently inferred as a historical failure.
 */
export const phaseTwoAuditProvider = {
  id: 'sdlc.phase-two-audit',
  audit: async ({ records }) => records.flatMap((record) => {
    const payload = record.payload ?? {};
    const audit = record.metadata?.audit ?? {};
    const issues = [];
    const add = (ruleId, severity, code, message, queryBasis, details) => issues.push(finding(ruleId, severity, code, message, record, queryBasis, details));

    if (record.logicalType === 'code-snapshot') {
      if (invalidSnapshot(payload) || audit.canonicalMaterialValid === false) add('sdlc.snapshot.integrity', 'error', 'SNAPSHOT_CANONICAL_MATERIAL_INVALID', 'Snapshot canonical identity or selected component material is incomplete.', 'current snapshot canonical digest/component list and capture receipt');
      if (payload.dirtyState === 'dirty' && audit.baseCommitProof === true) add('sdlc.snapshot.dirty-scope', 'error', 'DIRTY_SNAPSHOT_BASE_COMMIT_PROOF', 'Dirty snapshot was labeled as base-commit-only proof.', 'current snapshot dirty state and proof receipt');
      if (audit.recheck === 'input-changed') add('sdlc.capture.recheck', 'error', 'SNAPSHOT_INPUT_CHANGED_PERSISTED', 'Capture input changed during recheck but was retained as a valid snapshot.', 'current snapshot capture recheck receipt');
    }
    if (record.logicalType === 'git-commit-projection' && (invalidGitIdentity(payload) || audit.identityValid === false)) add('sdlc.git.identity', 'error', 'GIT_IDENTITY_INCOMPLETE', 'Commit projection lacks authoritative repository, object format, or full immutable object ID.', 'current git commit projection identity and ingestion receipt');
    if (record.logicalType === 'execution-run') {
      if (declaredFailure({ audit }, 'executionBoundary')) add('sdlc.execution.boundary', 'error', 'EXECUTION_BOUNDARY_VIOLATED', 'Execution receipt reports unbounded, unredacted, or persistence-confused process handling.', 'current execution audit receipt');
      if (audit.retryState === 'executed-not-recorded') add('sdlc.execution.retry', 'error', 'EXECUTION_RETRY_ARTIFACT_UNRESOLVED', 'Executed-but-not-recorded material lacks a resolved retry ingestion receipt.', 'current execution retry receipt');
      if (!payload.snapshotRef && audit.snapshotRequired === true) add('sdlc.run.snapshot-required', 'error', 'RUN_SNAPSHOT_MISSING', 'Execution declared snapshot-required but retained no exact snapshot reference.', 'current execution snapshot-required receipt');
    }
    if (record.logicalType === 'execution-result' && audit.producerCount !== undefined && audit.producerCount !== 1) add('sdlc.result.producer', 'error', 'RESULT_PRODUCER_CARDINALITY_INVALID', 'Execution result does not retain exactly one producing run.', 'current result producer-count receipt', { producerCount: audit.producerCount });
    if (record.logicalType === 'evidence') {
      if (declaredFailure({ audit }, 'scopeOutcomeExact')) add('sdlc.evidence.scope-outcome', 'error', 'EVIDENCE_SCOPE_OR_OUTCOME_INEXACT', 'Evidence scope or predicate/outcome policy is not exact.', 'current evidence scope/outcome audit receipt');
      if (declaredFailure({ audit }, 'verificationLineage')) add('sdlc.evidence.verification-lineage', 'error', 'EVIDENCE_VERIFICATION_LINEAGE_INVALID', 'Verification observation lacks one immutable envelope or verifier provenance.', 'current evidence verification-lineage receipt');
    }
    if (record.logicalType === 'review' && audit.findingsRevalidated === false) add('sdlc.review.finding-revalidation', 'error', 'REVIEW_FINDINGS_NOT_REVALIDATED', 'Required review findings were not revalidated against the successor round.', 'current review finding-revalidation receipt');
    if (record.logicalType === 'clarification-request' && audit.gateReceipt) {
      if (audit.gateReceipt.persisted === true || audit.gateReceipt.deterministic !== true) add('sdlc.gate.read-only', 'error', 'GATE_NOT_READ_ONLY_OR_DETERMINISTIC', 'Lifecycle gate receipt was persisted or lacked deterministic evaluation evidence.', 'current clarification gate receipt');
      if (audit.gateReceipt.completionPolicySatisfied === false) add('sdlc.gate.completion-policy', 'warning', 'COMPLETION_POLICY_UNSATISFIED', 'Completion gate was evaluated with missing required lifecycle evidence.', 'current clarification completion-policy receipt');
    }
    if ((record.logicalType === 'review' && payload.disposition === 'approved' && payload.reviewer?.kind !== 'human') || (record.logicalType === 'evidence' && audit.authorityValid === false)) add('sdlc.agent.authority', 'error', 'UNAUTHORIZED_APPROVAL_OR_VERIFICATION', 'An agent or service claimed reserved human or cryptographic authority.', 'current authority attribution');
    if (record.logicalType === 'clarification-request' && audit.linksTransitionValid === false) add('sdlc.clarification.links-transition', 'error', 'CLARIFICATION_LINK_OR_HISTORY_INVALID', 'Clarification link endpoints or successor history are invalid.', 'current clarification link/transition receipt');
    if (record.logicalType === 'evidence' && audit.queryDeterministic !== true) add('sdlc.query.determinism', 'error', 'QUERY_RESULT_NOT_DETERMINISTIC', 'Trace, evidence, or gate query omitted deterministic anchor, ordering, bounds, or policy metadata.', 'current evidence query receipt determinism declaration');

    return issues;
  }),
};