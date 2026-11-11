const ref = (record) => `${record.namespace}/${record.logicalId}@${record.recordId}:${record.version}`;
const reason = (code, message, refs = []) => ({ code, message, refs });
const same = (left, right) => left && right && left.namespace === right.namespace && left.logicalId === right.logicalId && left.recordId === right.recordId && left.version === right.version;
const equal = (left, right) => JSON.stringify(left) === JSON.stringify(right);

/** Conservative exact-scope evaluator; missing facts never become implicit proof. */
export const sdlcApplicabilityProvider = {
  policyId: 'sdlc.exact-evidence-v1',
  async evaluate(request) {
    const reasons = []; const evidence = request.evidence ?? []; const snapshot = request.snapshot;
    if (!snapshot || evidence.length === 0) return { state: 'unverifiable', reasons: [reason('SDLC_EVIDENCE_MATERIAL_MISSING', 'An exact snapshot and at least one evidence record are required.', [...(snapshot ? [ref(snapshot)] : []), ...evidence.map(ref)])] };
    if (request.assertion.snapshotRef && !same(request.assertion.snapshotRef, snapshot)) return { state: 'inapplicable', reasons: [reason('SDLC_SNAPSHOT_SCOPE_MISMATCH', 'The assertion snapshot reference does not match the resolved snapshot.', [ref(snapshot)])] };
    if (snapshot.payload?.completeness !== 'complete') reasons.push(reason('SDLC_SNAPSHOT_INCOMPLETE', 'The selected snapshot is not complete.', [ref(snapshot)]));
    const requiredScope = request.assertion.metadata?.sdlcScope;
    if (requiredScope) {
      const scopes = evidence.map((item) => item.payload?.sdlcScope);
      if (scopes.some((scope) => !scope)) return { state: 'associated', reasons: [...reasons, reason('SDLC_REQUIRED_SCOPE_MISSING', 'A required exact test/tool/claim/environment scope partition is absent.', evidence.map(ref))] };
      if (scopes.some((scope) => !equal(scope, requiredScope))) return { state: 'inapplicable', reasons: [...reasons, reason('SDLC_EXACT_SCOPE_MISMATCH', 'Observed test/tool/claim/environment scope differs from the assertion scope.', evidence.map(ref))] };
    }
    const requiredAuthority = request.assertion.metadata?.requiredSourceAuthority;
    if (requiredAuthority && evidence.some((item) => !equal(item.payload?.sourceAuthority, requiredAuthority))) return { state: 'inapplicable', reasons: [...reasons, reason('SDLC_SOURCE_AUTHORITY_MISMATCH', 'Evidence source authority differs from the assertion policy.', evidence.map(ref))] };
    const verificationRequired = request.assertion.metadata?.verificationRequired === true;
    if (verificationRequired && evidence.some((item) => item.payload?.verification?.state !== 'verified')) return { state: 'unverifiable', reasons: [...reasons, reason('SDLC_VERIFICATION_REQUIRED', 'Required evidence verification is absent or not verified.', evidence.map(ref))] };
    const unavailable = evidence.filter((item) => item.payload?.artifact?.availability && item.payload.artifact.availability !== 'available');
    if (unavailable.length) return { state: 'unverifiable', reasons: [...reasons, reason('SDLC_EVIDENCE_ARTIFACT_UNAVAILABLE', 'Required raw result material is unavailable.', unavailable.map(ref))] };
    const outcomes = evidence.map((item) => item.payload?.outcome).filter(Boolean);
    if (!outcomes.length) return { state: 'unverifiable', reasons: [...reasons, reason('SDLC_RESULT_OUTCOME_MISSING', 'Evidence has no normalized execution outcome.', evidence.map(ref))] };
    const predicate = request.assertion.predicate;
    const requiredOutcome = predicate === 'supports' ? 'passed' : predicate === 'contradicts' ? 'failed' : undefined;
    if (!requiredOutcome || outcomes.some((outcome) => outcome !== requiredOutcome)) return { state: 'associated', reasons: [...reasons, reason('SDLC_OUTCOME_NOT_PROOF_ELIGIBLE', 'Observed outcomes are not eligible for this assertion predicate.', evidence.map(ref))] };
    const current = request.currentSubjects ?? [];
    const stale = [request.assertion.source, request.assertion.target].some((endpoint) => current.some((item) => item.namespace === endpoint.namespace && item.logicalId === endpoint.logicalId && !same(item, endpoint)));
    if (stale) return { state: 'stale', reasons: [...reasons, reason('SDLC_SUBJECT_VERSION_STALE', 'A current subject version differs from this assertion endpoint.', current.map(ref))] };
    if (reasons.length) return { state: 'associated', reasons };
    return { state: 'eligible', reasons: [reason('SDLC_EXACT_SCOPE_ELIGIBLE', 'Exact snapshot, result outcome, and current subject versions agree.', [ref(snapshot), ...evidence.map(ref)])] };
  },
};