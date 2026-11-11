# Step P7-13 — Simulated Hello World automation pipeline

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P7-13`. Completion-gate scenario:
implementation simulation for the long-term vision.
Prerequisite: `P7-11` proven; U1–U4 and the P7-06 through P7-10 contracts are supplied
by their owning steps.

## Required reading

1. [`../README.md#phase-gate`](../README.md#phase-gate), [`../todo.md`](../todo.md), and
   [`../audit-matrix.md`](../audit-matrix.md)
2. [`P7-11-readying-execution-review-fixture.md`](./P7-11-readying-execution-review-fixture.md)
3. [`../../06/README.md#phase-gate`](../../06/README.md#phase-gate),
   [`../../06/data-flows.md`](../../06/data-flows.md), and all affected Phase 06 evidence
4. [`../../../../../long-term-planning/sdlc_product_discovery_and_audit_traceability.md`](../../../../../long-term-planning/sdlc_product_discovery_and_audit_traceability.md)
   § Illustrative paths — Hello world application
5. Phase 02 snapshot, run/result, evidence, and review contracts

## Objective

Add a strict, deterministic simulation of the complete clarified-work lifecycle. The
fixture begins by capturing the originating command and requirement `build a hello world
app`, demonstrates that unresolved language choice prevents readiness, asks one
policy-selected human question, records the human-attributed answer, invalidates the
pre-answer readiness result, and re-evaluates the exact successor work item. Only after
that re-readiness may the automation pipeline implement a minimal Hello World application
in the selected language. The runner must capture the candidate commit, run the app, and
capture terminal output/exit status as the minimal declared behavior test, upload/ingest
those observations, and drive the item through independent review to completion. This
fixture is required to move Phase 07 toward the long-term vision; it is not evidence of a
general code-generation product, deployment capability, or unrestricted autonomous agent.

## Numbered delivery steps

1. **Design:** Define generated fixture IDs and the captured initial command/requirement
   envelope for `build a hello world app`. Seed an exact scoped-work record whose hard
   requirements/scope, applicable architecture, and test strategy are known, but whose
   implementation language is an explicit unresolved clarification obligation. Define the
   selected policy, question text, authority partition, human answer shape, pre-answer
   readiness result, invalidation reason, successor input digest, re-readiness result, and
   final package digest. Define the exact requirement, product-scoped acceptance criterion,
   invariant where applicable, test case/test step, validation checkpoint, simulated
   implementor identity/profile, candidate sequence, review input set, and teardown/absence
   assertions. The scenario must use the existing inbox, readiness evaluator, isolated
   runner, and declared validation command; it must not rely on an LLM or an untrusted
   summary to create proof.
2. **Implementation:** Add a registered strict fresh-process PostgreSQL/Git fixture that
   captures the initial command and requirement, proves the language-ambiguous item is
   blocked, creates the policy-selected human question, records a human-attributed answer,
   invalidates the old readiness result, and deterministically re-evaluates the successor
   input. After re-readiness, finalize the selected-language package, invoke a deterministic
   simulated implementor that writes the Hello World app, capture the actual candidate
   OID/diff and changed paths, run the app through the declared command, capture terminal
   output/exit status/output digest, upload and ingest candidate/snapshot/run/result
   receipts through the existing public façades, and submit the exact evidence set to
   independent review. Preserve negative assertions that agent claims, summaries, or a
   passing command without the mapped receipt cannot complete or accept the work.
3. **Tests/audit:** Prove the initial command and requirement are preserved; the unresolved
   language blocks readiness; the selected policy asks exactly one human question; only a
   human-attributed answer unblocks the declared dependent work; the pre-answer readiness
   receipt is invalidated and the successor is re-evaluated; the generated selected-language
   app emits the exact Hello World output; the candidate is isolated and captured; terminal
   output is runner-observed and redacted; uploaded Phase 02 receipts are idempotent and
   linked; exact mappings traverse in both directions; independent review reaches `accepted`
   or `revision-required`; coverage gaps/stale/insufficient/manual-required states prevent
   acceptance; completion occurs only after the accepted review; summaries remain
   non-authoritative; and all PostgreSQL/Git/filesystem fixture state is removed. Record
   stable operation IDs, raw safe evidence, assertion results, and the long-term-vision
   handoff receipt.
4. **Commit:** Commit only the Hello World fixture, registered audit, and focused evidence
   after the strict fresh-process proof passes.
   **Proposed commit message:** `P7-13: Prove Hello World automation pipeline`

## Explicit non-goals

Do not build a general code-writing role, require a live model provider, deploy or publish the
application, merge or push changes, support multiple repositories or concurrent writers, or
turn the Hello World scenario into product-discovery/runtime authority. The simulated
implementor remains runner-bound and cannot write Vector storage, answer human questions,
self-review, self-accept, or manufacture Phase 02 evidence.

## Definition of done

`P7-13` is `proven` only when its registered strict fresh-process fixture demonstrates the
complete captured-command-to-human-clarification-to-re-readiness-to-Hello-World-candidate
pipeline with exact receipts, terminal-output test evidence, traceability, independent
review, completed work-item state, negative authority/coverage checks, safe observability,

## Completion evidence

Proven at deterministic fixture scope on 2026-09-16:
`npm run audit:phase7-hello-world -- --strict` passed command/requirement capture,
language-question blocking, human answer/re-evaluation, real Git candidate and terminal
output, exact mapping, independent review, and teardown/absence.
The fixture is bounded and does not by itself prove a general code-generation product;
a passing unit test or the existing Phase 06 fixture alone is not sufficient evidence.
