# Step P7-07 — Human inbox and deterministic readiness unblocking

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P7-07`. Workflow mapping: bounded W10.
Prerequisites: `P7-03` and `P7-05` through `P7-06` proven.

## Required reading

1. `../../06/human-decision-inbox.md` and `../../06/readiness-and-chunking.md`
2. Phase 02 clarification authority and lifecycle contracts
3. `../../../../workflow/workflow_module_detailed_design.md` §§35–37, 52–53
4. `../../../../../long-term-planning/sdlc_product_discovery_and_audit_traceability.md`
   (graph-grounded answers versus new human decisions)

## Objective

Implement a read-only, authority-filtered human decision inbox for targets whose
selected policy requires human input, and ensure attributed answers deterministically
invalidate and unblock only their declared dependent work. Before asking for new input,
consult permitted bounded graph context; a graph answer is not a human decision or approval.

## Numbered delivery steps

1. **Design:** Fix queue watermark, authorization filtering, deterministic sort/ties,
   allowed aggregate disclosure, policy-selected escalation explanation, answer/defer/
   reject semantics, and required-gate preservation. Define the consumption boundary for
   an upstream graph-answer result: answered/partial/conflicting/unavailable/new-decision
   states must be disclosed without treating a retrieved answer as human authority.
2. **Implementation:** Add inbox query and human-only clarification transition support;
   consume permitted bounded graph consultation before creating a new question; notify
   Workflow/SDLC readiness invalidation after valid successor answers.
3. **Tests/audit:** Prove one-question unblock, authority partition/no leak, stable
   ordering, graph-answered no-new-question behavior, partial/conflicting result
   disclosure, auto-dispatch without unnecessary question, defer/reject non-bypass,
   stale re-evaluation, and rejection non-persistence.
4. **Commit:** Commit inbox/clarification/invalidation work and focused evidence.
   **Proposed commit message:** `P7-07: Add human inbox readiness unblocking`

## Explicit non-goals

Do not let an agent answer questions, implement the upstream graph-answer service, or add
broad multi-domain waits.

## Definition of done

`P7-07` is `proven` with human-attributed unblocking and explainable deterministic queueing.

## Completion evidence

Proven on 2026-09-16: focused inbox tests/typecheck,
`npm run audit:phase7-inbox -- --strict`, and manifest validation passed human-only
ordering, actor rejection, and readiness-reevaluation metadata.