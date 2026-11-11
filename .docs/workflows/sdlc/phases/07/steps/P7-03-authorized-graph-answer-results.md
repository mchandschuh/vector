# Step P7-03 — Authorized bounded graph-answer results

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P7-03`. Upstream contract mapping: U3.
Prerequisites: `P7-01` and `P7-02` proven.

## Required reading

1. [`../README.md`](../README.md), [`../todo.md`](../todo.md), and
   [`../../06/human-decision-inbox.md`](../../06/human-decision-inbox.md)
2. [`../../../../../long-term-planning/sdlc_product_discovery_and_audit_traceability.md`](../../../../../long-term-planning/sdlc_product_discovery_and_audit_traceability.md)
   §§ graph consultation and future delivery implications
3. Phase 02 exact identity, authority, snapshot, privacy, and evidence contracts
4. [`../../06/contracts.md`](../../06/contracts.md) and
   [`../../06/readiness-and-chunking.md`](../../06/readiness-and-chunking.md)

## Objective

Implement a bounded, authorized, read-only graph-answer capability for questions about
already recorded product/workflow facts. Every result must disclose its scope, source
references, freshness, provenance, and result state. An answer may be answered, partial,
conflicting, stale, unavailable, or require a new human decision; it is never itself a
human answer, approval, readiness override, or acceptance decision.

## Numbered delivery steps

1. **Design:** Specify question scope and normalization, authority and privacy filters,
   bounded traversal and result budgets, exact source citation shape including bounded
   current-record title/summary information, snapshot/freshness
   watermark, provenance, contradiction/omission handling, result states, and the
   handoff contract consumed before a new human question is created.
2. **Implementation:** Add the read-only graph query/result provider through existing
   public read façades. Enforce authorization before traversal, bounded deterministic
   ordering, source citations, and non-authority metadata; reject writes, inferred
   answers, unrestricted traversal, and missing provenance.
3. **Tests/audit:** Prove allowed and denied scopes, bounded traversal, deterministic
   ordering, answered/partial/conflicting/stale/unavailable results, source and
   freshness disclosure, redaction/no-leak behavior, no-write semantics, and explicit
   separation from human authority with a strict fresh-process fixture.
4. **Commit:** Commit the graph-answer contract, provider, fixture, and focused audit
   evidence together.
   **Proposed commit message:** `P7-03: Add authorized graph-answer results`

## Explicit non-goals

Do not implement the human decision inbox, human answer/defer/reject transitions,
product-wide search, unconstrained semantic retrieval, or any path that lets a graph
result answer, approve, or close a required human decision.

## Definition of done

`P7-03` is `proven` when its U3 owner ledger, installed bounded graph capability,
registered strict audit, and fresh authority/provenance fixture all pass.

## Completion evidence

Proven on 2026-09-16: focused U3 tests/typecheck and
`npm run audit:phase7-graph-answer -- --strict` passed with bounded citations,
authorization/budget rejection, non-authority metadata, and teardown/absence.
