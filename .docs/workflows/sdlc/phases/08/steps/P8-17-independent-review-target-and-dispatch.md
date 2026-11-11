# Step P8-17 — Automatically create and dispatch independent review work

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P8-17`. Workflow mapping: §§11–13, 21–24, 32, 46–47, 51–55, and 58–59.

Prerequisites: P8-03 through P8-08 profile/worker/target/reconciliation foundations, P8-15 host-observed candidate
receipts, and P8-16 terminal candidate-completion disposition are proven. P8-17 creates/registers a separate review
target and lets ordinary P8-08/P8-11/P8-12 flow dispatch it. It does not merge/push/deploy, permit self-review, or
allow a review session to accept itself outside the existing human acceptance authority.

## Required reading

1. [`../todo.md`](../todo.md) P8-17, dependency chain, audit invariants 2 and 6, and P8-18 proof prerequisites;
   final P8-03–P8-08/P8-15/P8-16 contracts.
2. [`../../07/steps/P7-06-independent-review-and-revision-state-machine.md`](../../07/steps/P7-06-independent-review-and-revision-state-machine.md),
   [`../../07/audit-matrix.md`](../../07/audit-matrix.md), and P7-11 review fixture/audit evidence.
3. `modules/sdlc/src/{IndependentReviewProvider,ReviewStateCommands,ReviewCommands}.mjs`, review schemas,
   exact traceability/coverage providers, and relevant unit tests.
4. P8-03 profile identities, P8-04 worker grants, P8-05 matching, P8-07 target/package semantics, P8-08 registered
   target reconciliation, P8-10 descriptors, P8-11 manifests, P8-12 restricted tools, and P8-16 candidate-complete
   event/disposition contract.
5. `src/core/workflow` target/projection/candidate contracts/services and module generic-record/mutation boundaries.
6. `scripts/test/phase7_review_test.js`, `scripts/test/phase7_readying_review_test.js`, and PostgreSQL/Git audit
   conventions. Preserve that direct prototype output is not review proof.

## Objective

On exactly one P8-16 candidate-completion receipt, have SDLC materialize/reuse a versioned exact review successor and
register its target. Bind it to a distinct reviewer profile/capability requirement, a review packet of exact immutable
candidate/snapshot/run/result/context/package/coverage references, and separate read-only review tools. P8-08
reconciles the registered target; P8-11 can claim it only for a compatible reviewer worker; P8-12 launches a fresh
review session under the review manifest.

Independence is enforced across profile, worker registration/identity, and session correlation—not by a prompt phrase.
The implementor profile, worker, session, or candidate author cannot review or accept its own candidate. Review
outcomes distinguish revision-required from technical retry; only the established human-authorized exact review policy
may mark accepted. A review result cannot manufacture Phase 02 evidence or bypass coverage/current-snapshot checks.

## Required review target and packet contract

Define closed durable review-target/package and read-only packet DTOs with canonical source identity/idempotency:

- candidate completion attempt/candidate sequence and exact P8-15 candidate/snapshot/run/result receipt references;
  current candidate OID/snapshot, original target/package/context/profile/manifest safe correlations, exact requirements/
  criteria/invariants/test/checkpoints and coverage evaluator/provenance references;
- required reviewer profile/capability and independence exclusions: implementor profile ID, worker registration ID,
  worker principal/instance, session request/actual session identity, and any prohibited same authority relation;
- packet digest/version/bounds/redaction, declared read-only review operations, expected review disposition/findings
  schema, current-snapshot gate, review/revision budget, and safe presentation metadata; and
- review successor target registration receipt, queue/readiness state only as pending/reconciled, and idempotent
  linkage to the exact candidate—not a direct queue insert or immediate acceptance.

Create/reuse the review target once per exact candidate snapshot. A changed candidate/snapshot requires a new review
successor; it must not overwrite a prior review. Reject candidate-not-complete, absent/foreign/stale receipts or
coverage, profile/worker/session identity collision, invalid packet/schema, descriptor with mutation privilege,
duplicate conflicting source key, stale candidate snapshot, and any attempt to set accepted/merge/deploy directly.
Rejected input must not register target, create queue/attempt/manifest/review record, or alter candidate state.

## Numbered delivery steps

1. **Design review dispatch and independence identity.** Specify candidate-complete trigger/outbox/restart handling,
   exact identity and versioning for review successor/packet, profile/worker/session separation checks, coverage/current
   snapshot gates, review outcomes, revision-versus-technical-retry mapping, and idempotency. Keep SDLC vocabulary
   module-owned and use generic core registration/reconciliation only; no module DDL.
2. **Implement successor/packet/registration coordinator.** Consume P8-16 candidate completion through a bounded,
   idempotent host/domain coordinator. Build a redacted immutable packet via generic records/relationships, create or
   reuse exact review work/package, register the P8-07-style exact target with reviewer profile/capability requirements,
   and notify P8-08 only of the affected condition/target. Do not call enqueue or claim a reviewer directly.
3. **Implement restricted review descriptors.** Declare/resolve only separate read-only review packet/query operations
   under the reviewer profile. Enforce packet digest/current snapshot/attempt/session scope; never expose editor,
   terminal mutation, candidate ingestion, lifecycle complete/accept, or broad CLI/storage capability. Route a valid
   review finding/disposition through existing review ingestion/evaluator with human approval boundary intact.
4. **Focused tests.** Prove candidate completion yields one exact review successor/packet/registration and compatible
   worker eligibility; verify packet ordering/redaction/current-snapshot binding, duplicate replay, revised candidate
   creates distinct review, revision-required versus technical retry, and all self-review collisions across profile,
   worker, principal, and session. Assert stale/foreign/missing inputs/unlisted mutation tools do not alter target,
   queue, candidate, review, or acceptance state with named read-after-rejection checks.
5. **Strict PostgreSQL/Git audit.** Register P8-17 strict fixture with generated repository/candidate/receipt/profile/
   worker/session identities. Prove P8-16 completion → exact review work/packet/registration → P8-08 reconciliation →
   only compatible independent reviewer claim/fresh manifest; prove implementor profile/worker/session cannot review or
   accept, stale candidate requires a new review, and revision versus retry remains distinct. Include teardown/absence;
   no live model, merge, push, or deployment.
6. **Validate and commit.** Run focused SDLC/core/module/runner tests, schema/catalog/typecheck/lint, audit manifest/
   matrix checks, strict PostgreSQL/Git audit, and `git diff --check`; record dossier evidence and commit only P8-17
   artifacts. **Proposed commit message:** `P8-17: Dispatch independent review work`

## Implementation notes

- `sdlcIndependentReviewProvider` currently rejects same candidate implementor/reviewer identity and differentiates
  accepted, technical-retry, failed-terminal, and revision-required. It is a deterministic evaluator, not a durable
  review-target dispatcher; extend it through closed records/coordinators rather than trusting caller payload.
- `ReviewCommands` requires a human actor for an approved persisted review. A reviewer agent may prepare bounded
  findings, but cannot self-approve or replace this authority.
- Queue membership remains the projection of exact target readiness. Review registration/notification is not an
  arbitrary queue API, and a passing candidate is not a review acceptance.

## Explicit non-goals

Do not merge/push/deploy, accept a candidate automatically, let an implementor/reviewer reuse its own profile/worker/
session, add mutable repository or Phase 02 ingestion tools to review, execute a real model fixture, or implement
multi-reviewer fan-out/fleet workflow.

## Definition of done

`P8-17` is `proven` only when strict PostgreSQL/Git evidence proves each completed candidate produces one exact,
redacted, independently capability-matched review successor that ordinary reconciliation/claim dispatches, while every
self-review/acceptance collision, stale/foreign packet, and revision/retry confusion fails closed without queue or
candidate mutation.
