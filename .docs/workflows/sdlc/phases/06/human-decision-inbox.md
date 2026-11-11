# Human Decision Inbox and Clarification Prioritization

> **Delivery placement:** This retained design is not part of the narrow Phase 06
> automatic-execution happy path. Its implementation ordering, evidence, and step
> prompts are owned by [Phase 07](../07/README.md), especially `P7-03`. It remains
> here as the SDLC policy reference for the Phase 07 implementation.

## Purpose

The operator inbox turns open questions into a prioritized, explainable decision queue.
It does not choose answers. It helps a human spend attention where an authorized answer
most safely advances agent-ready work.

The inbox reads existing Phase 02 clarification requests plus Phase 06 pattern-choice,
policy-exception, and planning-review questions. All items retain their original stable
request/question IDs, answer history, authority requirement, options, and blocked gates.
For Phase 02 compatibility, the queue treats the current request payload's stable
`questionId`, `required`, `state`, `affectedRefs`, and `blocksGates` fields as
authoritative; it does not infer a question's state from a relationship or prose.

## Queue result

`sdlc readiness queue` (proposed) returns a read-only ordered list. Each row includes:

- question and clarification IDs, title, type, required authority, options, rationale,
  and cited exploration evidence;
- direct blocked planned-commit versions and transitive downstream impact;
- each affected commit's latest readiness result, remaining blockers, business priority,
  critical-path position, risk, and age/escalation state;
- a deterministic score breakdown and policy version; and
- a plain-language explanation, such as: *“Answer Q-17 first: C-4 has no other blocker;
  resolving it also enables C-5 and C-6.”*

The command must expose every tie-break field. It must never present ranking as a
recommendation for one answer option or mutate question, gate, or readiness state.
It authorizes neither an answer nor a policy exception.

## Priority calculation

The profile defines weights, but the ordering normally considers:

1. **Immediate readiness gain:** resolving the question makes one or more commits
   ready without another blocker.
2. **Downstream unblocking value:** number and criticality of transitively dependent
   planned commits.
3. **Business and deadline priority:** explicit owner-provided priority, never inferred
   from model text.
4. **Risk reduction and authority scarcity:** safety-critical decisions or decisions
   waiting on a scarce authorized operator may rise in the queue.
5. **Resolution leverage:** a clear, well-evidenced choice with a large benefit may be
   prioritized above a vague research question.
6. **Age/escalation:** prevent starvation while retaining transparent policy behavior.

Missing graph or scoring input results in visible `unverifiable`/warning fields rather
than a fabricated rank. The policy can partition the queue by authority to avoid
showing a human decisions they cannot make. Partitioning must use the same
authorization/disclosure policy as its underlying reads: an inaccessible planned commit
contributes only a permitted aggregate impact or an explicit partial/unknown warning,
never leaked title, path, rule, or question content.

The queue computes priority from one declared graph watermark and selected policy
version. It returns `inputWatermark`, calculation time, candidate count before/after
authorization filtering, deterministic sort keys, and pagination/cursor rules. A
consumer refreshes rather than merging ranks when a relevant clarification, dependency,
or readiness input changes.

## Answering loop

1. The operator opens a queue item and sees its exact affected versions, candidate
   patterns/alternatives, design-brief citations, constraints, and potential impact.
2. The operator can choose **answer**, **request more exploration**, **defer with a
   reason**, or **reject every presented option**. The guided flow previews the
   resulting gate impact and affected planned commits; it never hides uncertainty
   behind a required default.
3. An answer uses the existing `sdlc clarify answer` successor-update contract, or a
   proposed `sdlc run human-clarifier` flow that composes that same update with
   `actor.kind=human`, an expected request version, and declared answer authority.
4. More exploration creates a separately attributable design-brief/work/clarification
   proposal; it does not mark the existing question answered. Defer/reject outcomes are
   proposed Phase 06 clarification extensions and must receive closed state-transition
   schemas, authority rules, and gate behavior before they can write durable state.
5. Vector creates a successor clarification version and, where appropriate, an exact
   decision or instruction-pack selection link. It never rewrites old questions.
6. The system marks affected briefs/readiness/prompt compilations stale and schedules
   deterministic re-evaluation.
7. The refreshed queue explains the new ordering and whether each affected planned
   commit is ready, blocked, needs split, or needs approval.

The guided flow may draft an answer or decision record, but final human confirmation is
required before durable attribution. An agent cannot close a question by claiming that
its own recommendation was accepted.

For a required question, *defer* means an attributed open-state note and optional
escalation date; it is not cancellation, resolution, or a gate override. Rejecting all
options similarly preserves the original question and normally creates a successor
question or exploration task. Current Phase 02 commands expose `answer`, `cancel`, and
`reopen` only; they do not yet provide these defer/reject transitions. The Phase 06
schema must make these outcomes explicit and preserve the `blocksGates` behavior so the
queue and readiness evaluator cannot mistake them for an answer—or accidentally use a
cancellation as a bypass of a required decision.