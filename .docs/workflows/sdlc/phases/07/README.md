# Phase 07 — Workflow Review, Readying, and Observability

**Status:** Proposed design; no Phase 07 runtime capability exists today.
**Predecessor:** [Phase 06 — Workflow-Backed Automatic Execution](../06/README.md).
**Interlaced generic architecture:** [Workflow detailed design](../../../workflow/workflow_module_detailed_design.md) §57.
**Upstream operational direction:** [Product discovery and audit traceability](../../../../long-term-planning/sdlc_product_discovery_and_audit_traceability.md).
**Owner:** [Phase 07 implementation todo](./todo.md).

## Purpose

Phase 07 first establishes the bounded upstream contracts needed to identify eligible
scoped work, preserve exact traceability, consult authorized graph facts, and evaluate
criterion/invariant coverage. It then extends a proven Phase 06 automatic execution happy
path into the first bounded readying loop for those eligible items. It adds independent
review/revision, explainable human clarification unblocking, and one focused
inference-assisted role at a time for decomposition and design exploration. Those roles
produce attributed proposed planning and execution-package content; deterministic policy
selects auto-dispatch versus human question/approval/more-design escalation. Phase 07 also
promotes workflow observability sufficient for an operator to distinguish liveness,
validation health, containment, and non-authoritative agent commentary.

```text
captured command and requirement
  → scoped work item with exact readiness inputs
  → focused decomposition proposal
  → focused commit-scoped design exploration / explicit remaining questions
  → policy-selected human clarification when ambiguity remains
  → human answer → dependent readiness invalidation → deterministic re-evaluation
  → finalized planned commit with exact criterion/test mappings and policy-selected dispatch eligibility
  → Phase 06 candidate-commit execution, validation, terminal-output capture, and observation ingestion
  → independent review
  → accepted | revision-required | failed-terminal | new planning work
```

## Phase 07 boundaries

- P7-01 through P7-04 establish the bounded U1–U4 input contracts before the review,
  readying, and observability work begins. Each has its own owner ledger, installed
  capability, strict audit, and fresh fixture evidence.
- Phase 07 consumes a scoped work item only after upstream product discovery has made
  its requirements, scope, applicable architecture, and initial test strategy ready.
  It does not turn raw product intent into a product boundary, requirements, architecture,
  repository/bootstrap disposition, or product-scoped acceptance-criterion allocation.
- Phase 06 W1–W6 must be proven before Phase 07 introduces an automated role that can
  create new planned work or review a candidate execution.
- Human answers and approvals remain explicitly human-attributed when policy requires
  them. A role can formulate a question or proposal but cannot answer, approve, or
  close it by inference.
- Decomposer, explorer, and reviewer roles have one bounded responsibility and return
  proposals/observations. They are not general autonomous project managers.
- The deterministic readiness evaluator and final-handoff compiler remain non-agent
  services. Planning/package synthesis may use attributed inference before finalization.
- Implementors continue to run only through the isolated runner and Phase 02 evidence
  ingestion path established in Phase 06.
- Phase 07 preserves exact upstream requirement, product-scoped acceptance-criterion
  (`AC-{number}-{short-description}`), invariant, test-case, and test-step mappings in
  its proposals, package, status, review, and fixture paths. It does not allocate those
  identifiers or infer that a related passing test is sufficient evidence.
- Monitor/summarizer output is commentary; deterministic event, command-outcome,
  budget, heartbeat, and validation facts remain the basis for containment and later
  quality analysis.

## Explicit non-goals

- Broad semantic context enrichment (Workflow W8), unconstrained agentic context
  curation, cross-domain fan-out/fan-in, and multi-repository execution.
- Unbounded product idea/interaction-profile lifecycle, unconstrained requirements or
  architecture discovery, unrestricted graph search, product-wide acceptance-criterion
  allocation outside the U2 contract, and coverage decisions outside the declared U4
  policy/evaluator contract.
- Parallel repository writers, automatic merge/push/deploy, remote worker fleet/HTTP
  transport, automatic model switching, or a calibrated cross-model quality score.
- Allowing a reviewer, summarizer, or implementor to self-accept work or manufacture
  Phase 02 evidence.

## Phase gate

Phase 07 is complete only when strict fixtures prove an already scoped simple work item
with exact requirement/criterion/invariant and planned test mappings can receive a
bounded decomposition/design proposal, have its selected policy either auto-dispatch or
require an explicit human question, finalize an execution package, execute through the
proven Phase 06 candidate-commit/validation/ingestion path, and receive an independent
review that drives `accepted` or `revision-required`. The human-escalation fixture must
show that an attributed answer causes deterministic re-evaluation. The operator proof
must also show safe real-time run state and distinguish deterministic validation health
from inferred summarizer commentary, including coverage gaps or stale/insufficient
evidence that prevent acceptance. Before the final gate, a separate strict fixture must
capture the initial ambiguous request `build a hello world app`, preserve its command and
requirement provenance, and use selected policy to ask a human which language to use. The
fixture must record the attributed answer, invalidate the pre-answer readiness result,
re-evaluate the dependent work, and only then simulate implementation of the long-term
illustrative Hello World application. The simulated implementor must write the selected
language's app into an isolated repository, produce a captured candidate commit, run the
app and capture its terminal output as the declared test result, upload/ingest the observed
receipts, and complete the work item only after independent review. This is not evidence of
production deployment or general code-generation proof.

## Artifact map

| Document | Purpose |
| --- | --- |
| [todo.md](./todo.md) | Authoritative ordered Phase 07 delivery and evidence ledger. |
| [steps/](./steps/README.md) | One agent-executable prompt per ledger row. |
| [audit-matrix.md](./audit-matrix.md) | Phase 07 operator-proof contract and promotion rules. |
| [Product discovery and audit traceability](../../../../long-term-planning/sdlc_product_discovery_and_audit_traceability.md) | Design source for U1–U4 boundaries and deferred broader product-discovery work. |
| [review-iterations.md](../06/review-iterations.md) | Retained historical Phase 06 broad-design rationale. |
| [human-decision-inbox.md](../06/human-decision-inbox.md) | Phase 07 human-inbox policy reference. |
| [Workflow detailed design](../../../workflow/workflow_module_detailed_design.md) | Generic W7–W10 architecture source. |