# Phase 2 Command and Result Examples

These are target-state examples. Implementers must first confirm the family/subcommand
in CLI help and its introspection schema, then reconcile the example with the current
command adapter and formatter before freezing exact JSON Schemas. Do not run a commit
form until the corresponding dry run accepts the identical canonical input.

## Canonical JSON envelope and result examples

All Phase 2 JSON uses the existing core envelope exactly: success is
`{"success":true,"action":"<command>","result":{...}}`; failure is
`{"success":false,"action":"<command>","error":{"code":"...","message":"...","details":{},"hint":"..."}}`.
`details` and `hint` are optional, but every result below preserves exact IDs rather
than replacing them with prose. These are canonical target-state payload shapes, not
evidence that the commands are available today.

### Snapshot component
```json
{"success":true,"action":"sdlc snapshot capture","result":{"snapshot":{"logicalId":"snapshot_sha256_abc","recordId":"rec_snapshot_v1","digest":"sha256:abc","repository":{"authority":"repo:payments","headOid":"0123abcd"},"completeness":{"worktree":"dirty","untracked":"excluded","environment":"allow-listed"},"redactions":[{"kind":"environment","reason":"not-allow-listed"}]},"receipt":{"planId":"mut_capture_1","correlationId":"cap_1","created":["snapshot"],"unchanged":[],"externalEffects":{"capture":"completed","execution":"not-started"}}}}
```

### Applicability decision and exact evidence finding
```json
{"success":true,"action":"sdlc evidence show","result":{"anchor":{"namespace":"payments","logicalId":"req_permissions","recordId":"rec_req_v2"},"applicability":[{"assertionId":"assert_support_1","state":"eligible","reasons":[],"snapshot":{"logicalId":"snapshot_sha256_abc","recordId":"rec_snapshot_v1","digest":"sha256:abc"},"runId":"run_482","resultId":"result_482","outcome":"passed","evaluatedBy":{"moduleId":"sdlc","moduleVersion":"2.0.0","policyId":"sdlc-evidence-v1"}}],"findings":[{"id":"finding_missing_ac2","severity":"warning","code":"EVIDENCE_MISSING","message":"No eligible assertion covers ac-2.","affectedRefs":["req_permissions@rec_req_v2"],"disposition":"open","requiredEvidence":["assert_support_ac2"]}]}}
```

### Compound plan receipt
```json
{"success":true,"action":"sdlc run ingest","result":{"receipt":{"planId":"mut_run_482","correlationId":"run-482","source":{"authority":"ci:github","idempotencyKey":"run-482:attempt-1","payloadDigest":"sha256:input"},"created":{"records":[{"logicalId":"run_482","recordId":"rec_run_v1"},{"logicalId":"result_482","recordId":"rec_result_v1"}],"relationships":["assert_executes_1","assert_produces_1"],"assertions":["assert_support_1"]},"unchanged":[],"applicability":[{"assertionId":"assert_support_1","state":"eligible","reasonCodes":[]}],"rollback":{"durableState":"committed"},"externalEffects":{"capture":"not-requested","execution":"not-started"}}}}
```

### Rejected compound plan (no persistence)
```json
{"success":false,"action":"sdlc run ingest","error":{"code":"EVIDENCE_APPLICABILITY_REJECTED","message":"Claim snapshot does not match the executed snapshot.","details":{"reasonCodes":["SNAPSHOT_SCOPE_MISMATCH"],"claimRef":"req_permissions@rec_req_v2","snapshotRef":"snapshot_other@rec_snapshot_v1","rollback":{"durableState":"not-persisted"}},"hint":"Ingest against the exact snapshot or omit the unsupported proof claim."}}
```

The matching audit must read after this rejection and prove that `run_482`,
`result_482`, and every candidate assertion are absent. Human output must not replace
an inapplicable/stale/unverifiable decision with “verified” or “approved”.

## Ask several questions
```bash
vector sdlc clarify ask --namespace payments --payload '{
  "title":"Authorization design questions",
  "answerFrom":{"kind":"human","id":"product-owner"},
  "questions":[
    {"questionId":"q_scope","text":"Is access cross-organization?","rationale":"Changes trust boundary.","required":true,"answerFormat":"single-choice","choices":["no","yes"],"affectedRefs":[{"logicalId":"req_permissions"}],"blocksGates":["design-approve","implementation-start"]},
    {"questionId":"q_timeout","text":"Preferred session timeout?","rationale":"Needed for a default test matrix.","required":false,"answerFormat":"free-text","affectedRefs":[{"logicalId":"req_session"}],"blocksGates":[]}
  ],
  "assumptions":[{"questionId":"q_timeout","text":"Use 30 minutes until answered."}]
}' --actor-kind agent --actor-id planner --json
```

The result includes request logical/record IDs, created `clarifies` links,
question IDs, open required IDs, blocked gates, assumptions, and plan receipt.

## Answer and create a decision atomically
```bash
vector sdlc clarify answer clarify_auth --answer q_scope=no \
  --create-decision '{"logicalId":"decision_org_boundary","title":"Same-organization authorization"}' \
  --actor-kind human --actor-id product-owner --json
```

The result includes the successor request version, answer actor/time/value,
decision ID, `resolvedBy` link, and remaining open questions. Unauthorized human
attribution fails with `CLARIFICATION_ANSWER_AUTHORITY_INVALID` and persists
nothing.

## Ingest a run
```json
{
  "snapshotId": "snapshot_sha256_abc",
  "source": {"authority": "ci:github", "idempotencyKey": "run-482:attempt-1"},
  "executes": [
    {"namespace": "payments", "logicalId": "test_auth", "recordId": "rec_test_v3"}
  ],
  "results": [{"outcome": "passed", "summary": "18 assertions passed"}],
  "claims": [
    {"predicate": "supports", "target": {"logicalId": "req_permissions", "recordId": "rec_req_v2"}, "scope": {"criteria": ["ac-1"]}}
  ]
}
```

The receipt groups created records/assertions and applicability decisions. A
dirty snapshot can be eligible for itself but is never proof for its base commit.

## Dry run, commit, and receipt check
```bash
vector sdlc run ingest --namespace payments --actor-kind service --actor-id ci-github \
  --correlation-id run-482 --source-idempotency-key run-482:attempt-1 \
  --command-file run-482.json --json --dry-run

# Commit only after the accepted dry run, with the exact same input and provenance.
vector sdlc run ingest --namespace payments --actor-kind service --actor-id ci-github \
  --correlation-id run-482 --source-idempotency-key run-482:attempt-1 \
  --command-file run-482.json --json
```

Verify the returned correlation/source identity, created-or-unchanged run/result IDs,
exact snapshot/test/claim versions, admitted or rejected assertion decisions, and
warnings. If a CI process already executed but ingest fails, retain the redacted retry
artifact and rerun **only** `run ingest` with the same canonical source identity; never
rerun the test merely to recover durable recording.