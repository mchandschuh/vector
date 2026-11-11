# Readiness, Confidence, and Chunking Policy

## Separate concepts

Phase 06 initially evaluates two related but non-interchangeable questions:

1. **Hard readiness:** are all mandatory artifacts exact, current, policy-valid, and
   approved by the required authority?
2. **Execution confidence:** how well does the available context support a successful
   agent execution of this exact planned-commit version?

Chunking fitness (split, batch, or hold) is Phase 07 work. It remains a future policy
input and never silently changes a Phase 06 planned-commit boundary.

A high score never overrides a missing requirement, stale design brief, unresolved
required clarification, missing validation plan, unmet predecessor, or required human
approval. Scoring informs risk treatment; it does not manufacture readiness.

Readiness is a policy-selected dispatch decision for an exact input set at an evaluation
time, not a durable current-state label or universal human-approval requirement. Like
Phase 02 applicability, an old evaluation remains a useful immutable observation but
must be recomputed for a changed selected context. It is not evidence that the
implementation will succeed or that the resulting code is correct.

## Execution-policy profile

An `execution-policy-profile` is a closed, versioned policy selected explicitly by
repository/branch/agent class. It contains:

- factor weights and score ranges;
- `minimumConfidence`, `maxComplexity`, `maxRisk`, `maxEffort`, and `maxContextLoad`;
- runner/context/time/token/cost/output budgets and forbidden execution combinations
  (for example migration plus unrelated UI work);
- mandatory artifacts, validation/review requirements, and human-approval thresholds;
- policy ID/version, effective selection rule, and explanation vocabulary.

The policy first evaluates deterministic hard gates: required artifacts,
clarifications/predecessors, exact snapshot/context freshness, redaction/budget rules,
allowed capabilities, and repository write-scope availability. It may then consume
attributed inference signals such as ambiguity, risk, complexity, or predicted execution
confidence only where the producer/profile/version, bounded input provenance,
uncertainty behavior, threshold, and escalation outcome are declared. Inference never
overrides a hard gate or grants approval.

The profile additionally declares evaluator implementation/version, deterministic
normalization and rounding rules, required versus optional factors, missing-data
disposition, score-exception authority/expiry, and the exact readiness gate(s) it
governs. The profile is selected before scoring and its selected version is recorded in
every result; an evaluator must not choose a more permissive profile as a fallback.

Changing a policy creates a new version. It influences later evaluations only. An
earlier approval remains attributable to its exact policy version but must be
re-evaluated if a gate requires the current selected policy.

Each factor and threshold has a stable identifier. Profiles may add a new factor or
model-specific calibration only by declaring its evaluation semantics, missing-data
behavior, weight, and explanation code. An unrecognized factor cannot silently alter
the effective score; the evaluator reports the profile as unsupported or ignores the
factor only where the selected profile explicitly permits that compatibility mode.

## Scorecard and result

The evaluator consumes an exact planned-commit version, exact cited artifacts, policy
version, and repository analysis observations. It returns an immutable scorecard:

| Dimension | Illustrative inputs |
| --- | --- |
| Confidence (0–100) | acceptance-criteria clarity, selected-pattern certainty, comparable-change evidence, dependency certainty, validation specificity |
| Complexity | changed components/APIs/data shapes, control-flow novelty, cross-cutting concerns |
| Risk | security/privacy, data/schema migration, public compatibility, irreversible action, blast radius |
| Effort | estimated tool/model/context/time budget; not a promise of elapsed time |
| Context load | source/rule/history volume and ambiguity required to act safely |
| Coupling | change coupling, shared hot-file/conflict likelihood, prerequisite depth |

Every dimension includes factor values, missing inputs, source IDs, and stable reason
codes. Scores are policy calculations, not model self-reports. Historical calibration
may later compare predicted values with retries, failed checks, review findings,
rollbacks, and elapsed resource use, but it must not silently change past results.

### Evaluation order and non-score states

The evaluator applies deterministic checks in this order and keeps every failure in
the result:

1. Resolve the planned-commit, its exact input references, selected policy, evaluator,
   and required repository-analysis observations. Missing/unavailable material yields
   `unverifiable`, not a zero score.
2. Check namespace/repository scope, predecessor versions, required artifact ownership,
   clarification question state, rule compatibility, and policy authority. A conflict
   or missing mandatory condition yields `blocked` with reason codes.
3. Check source freshness. Any selected successor/input mismatch yields `stale`; the
   old observation remains queryable but cannot permit prompt compilation.
4. Normalize eligible factor inputs, calculate the score/budget vector, and apply
   split/batch/approval thresholds. Only this step can yield `ready`, `at-risk`,
   `needs-split`, `batch-candidate`, or `needs-human-approval`.

`unverifiable` and `stale` are distinct from `blocked`: the former say the evaluation
cannot safely speak for its selected input set, while `blocked` says known policy or
dependency conditions prohibit proceeding. Each result includes exact input refs,
canonical input digest, evaluated-at time, evaluator/profile version, ordered reasons,
and a `nextAction` such as `refresh-design-brief`, `answer-question`, `split`, or
`request-human-approval`.

The evaluator returns one outcome:

- `auto-dispatch` — all hard prerequisites pass and selected policy allows unattended
  execution without a human approval;
- `needs-human-approval` — prerequisites pass but policy requires an explicit human
  risk acceptance or score exception;
- `needs-human-question` — policy requires a human answer before the exact target can
  be dispatched;
- `needs-more-design` — deterministic or attributed inference policy requires a
  narrower/clearer finalized execution package before dispatch;
- `needs-smaller-planned-commit` — policy requires a successor split before dispatch;
- `at-risk` — technically ready but below preferred confidence or near a soft budget;
- `blocked` — a hard prerequisite, question, authority, or predecessor is unsatisfied.

`at-risk` is a warning state, not a permission state. The policy determines whether it
can auto-dispatch, requires a human question/approval, or needs more design. Phase 06
does not automatically split or batch work.

An approval exception authorizes only the exact evaluation input digest, policy version,
and expiry window. A new profile, successor artifact, changed predecessor, or expired
exception requires another evaluation and, where policy says so, another human decision.

## Deferred split and batch rules

Phase 07 will evaluate split/batch proposals. A future policy should split when the
planned commit has independently releasable behavior, unrelated
components, more than one rollback boundary, a migration mixed with unrelated change,
incompatible validation requirements, excessive context load, or a separable high-risk
area. A split creates successor planned commits with explicit predecessor links; it
does not erase the original planning rationale.

Batch only if all proposed units share a coherent outcome and their **combined** vector
meets policy:

```text
combined effort ≤ budget
combined context load ≤ budget
combined risk ≤ allowed risk
one validation boundary
one coherent review and rollback boundary
no unresolved inter-commit ambiguity
```

Coupling is informative, not decisive: code that changes together may be batched, but
a security-sensitive or irreversible operation may remain isolated despite high
coupling. Low lines-of-code is never sufficient evidence of low complexity or risk.

`batch-candidate` will not be permission to replace the member plans. The planner creates a
new explicit combined planned-commit version (or retains separate members) and runs the
same consistency, readiness, prompt, review, and rollback checks over that exact
combined scope. It must preserve links to the member rationale and prevent duplicate
implementation of a member after the combination is adopted.

## Freshness and invalidation

Readiness becomes stale when any cited requirement, decision, test, instruction-pack,
design brief, policy profile, repository analysis, predecessor, or clarification state
changes. The old score remains an immutable historical observation but cannot permit
implementation of the successor input set. The evaluator reports the exact stale
references and the smallest required refresh action.

The evaluator may cache a result only by canonical input digest and evaluator/profile
version. Cache reuse must still re-resolve each cited exact version and question state;
it cannot treat a mutable current pointer, branch name, or semantic similarity result as
an equivalent input.