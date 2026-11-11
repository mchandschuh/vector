# Phase 09 Ambiguity, Graph Context, and Human-Question Policy

## Typed planning issues

Required issue kinds include missing fact, underspecified scope, competing valid options, conflicting inputs, risk/policy-sensitive choice, external dependency uncertainty, acceptance ambiguity, existing-system ambiguity, cost/operability ambiguity, security/privacy ambiguity, and sequencing ambiguity. Materiality is about downstream effect, not model confidence.

## Graph-before-ask pipeline

```text
planning issue
  -> request bounded authorized P7 graph context
  -> P7 returns answered/current context or unavailable under its existing non-authority contract
  -> Phase 09 classifies sufficiency: sufficient | partial | conflicting | insufficient | human-decision
  -> deterministic disposition: explicit safe default | bounded more analysis | ask human | block | reject
```

Phase 09 never widens graph scope because the answer is inconvenient and never fabricates missing facts when the provider is unavailable.

## Ask-human rule

Ask only when the issue materially changes scope, architecture, risk, acceptance criteria, cost, authority, or planned work; no applicable safe policy default exists; the decision belongs to a named human; the question is bounded/decision-oriented; and the answer has a known bounded reevaluation/invalidation effect.

## Question identity, ordering, and batching

Reuse `clarification-request` and its existing question IDs/answer formats/affected refs/blocked gates/batch/partial-answer lifecycle. Add a semantic equivalence key derived from the issue kind, decision target/requested field, affected semantic identities/exact refs as adopted, answer domain, and policy version. Equivalent rewordings must not create duplicate open/answered decisions.

Dependency-ordered questions are asked one at a time. Only independent questions may be batched. Priority is deterministic from blocked work, risk, irreversibility, and information value. Enforce an explicit budget and preserve unanswered/deferred state truthfully.

## Answer application

A human answer is durable attributed input, not automatically product truth. Structured answer forms may have explicit deterministic successor mappings approved by P9-30/P9-31. Free text is interpreted only into a proposal that passes normal finalization authority. Wrong-human, wrong-product, wrong-version, stale, replay-conflicting, or superseded answers reject without mutation.

## Non-goals

No agent self-answer, no model-confidence threshold as authority, no silent policy override, no question schema fork, no hidden broad graph retrieval, and no direct readiness/queue mutation from a human answer.
