# Phase 2 Test Plan and Exit Evidence

## Decision-adoption evidence

Before a Phase 2 runtime item is implemented, run
`npm run audit:phase2-decisions`. The static audit has invariant IDs
`PHASE2_DECISIONS_ARE_PROJECT_ADOPTED`,
`PHASE2_ADOPTION_DOES_NOT_PRETEND_RUNTIME_EXISTS`, and
`PHASE2_DETAILED_REGISTER_AND_TODO_LINK_TO_ADOPTION`; its stable steps H1, B1, B2,
B3, and N1 prove project-log adoption, detailed-register/todo traceability, and the
negative no-automatic-proof boundary. It does not prove runtime behavior; each runtime
item must add its own unit, integration, and operator evidence.

## Ownership
Core assertion/plan/storage tests live under `tests/`. SDLC schemas, commands, Git adapters, evidence applicability, validators, fixtures, and integration tests live under `modules/sdlc/tests/`. Root `scripts/test/` contains only checked-in operator audits. A synthetic non-SDLC module proves portability of generic assertion/plan contracts.

## Unit tests
- assertion DTOs, exact refs, definition resolution, deterministic queries and receipts;
- atomic plan alias resolution, ordering, dry-run, conflict and rollback orchestration;
- SDLC schema positives/negatives for every promoted record/predicate;
- canonical snapshot test vectors (clean, staged, unstaged, untracked, config/toolchain changes);
- path/symlink/secret/redaction and argv/timeout/output-limit controls;
- applicability matrix for outcomes, exact/stale versions, dirty snapshots, missing inputs, review changes and contradictory evidence;
- convenience commands generate plans only and delegate once to generic façade.
- clarification request schema/status derivation, stable multi-question IDs, choice
  contracts, answer versioning, partial answer, cancel/reopen, gate targeting, explicit
  assumptions, actor authority, and request-to-artifact links;

## Integration tests
- replay-safe migration/catalog/index checks;
- initial module upgrade promotes Phase 2 definitions atomically; failed promotion retains Phase 1 state;
- full snapshot/run/result/assertion transaction and injected rollback at each operation;
- idempotent retry versus conflicting source key;
- JSONL exact round trip and invalid import non-persistence;
- fresh-process installed-module routing and generic command/assertion parity;
- subprocess capture fixtures in temporary Git repositories for commit, dirty tree, rebase, force-push observation, squash/cherry-pick identity distinctions;
- read-after-rejection for unrelated snapshot/version proof.

## Gold fixture
A module-owned fixture includes requirements/decisions/work/artifacts/tests; clean and dirty snapshots; pass/fail/skipped/error runs; rerun; contradictory results; review invalidated by another commit; ref movement; verified/unverified evidence; unsupported requirement; completed work without artifact. IDs are distinct and assertions cite exact versions.

It also includes one multi-question planning clarification: one answered question that
creates a decision, one still-open required question blocking implementation, one
non-required question with an explicit assumption, and the complete request version
history. Negative controls prove an agent cannot self-attribute a user answer and an
answer to stale/unknown question text does not mutate state.

## Agent acceptance workloads
Prove machine-readable answers to: what should be built/tested; what snapshot was tested; which evidence supports/contradicts this exact requirement; why approval is stale; what changed since review; which work lacks output; which requirements lack passing evidence; what context an implementation/test/review agent needs. Explicit graph facts and missing/stale states must be exact; semantic inference is excluded.

Also prove: what questions await the user; which gate each blocks; why each is needed;
what assumptions permit continued drafting; which answer changed a decision or
requirement; and whether an agent handoff preserves all unanswered questions.

## Strict operator audit
`scripts/test/sdlc_evidence_test.js` is the strict fresh-process audit and `npm run audit:sdlc-evidence` is its operator route. It prints scope/non-goals/runtime, invokes actual CLI in fresh processes, checks help for its implemented surfaces, parses JSON, captures clean/dirty snapshots, ingests an observed test and idempotent retry, attests/verifies evidence, proves service verification and human clarification authority rejection, reports review invalidation, and tears down its namespace with named invariants. It deliberately does **not** claim argv execution, JSONL transfer, external artifact retrieval, or unimplemented matrix rules.

The strict audit also creates a multi-question clarification request, partially answers
it as the declared user actor, proves the request/version/link/gate output, rejects an
agent-attributed user answer with read-after-rejection, and verifies open questions
survive JSONL round trip and teardown.

## Rule-to-fixture coverage gate

Before an audit-matrix rule is marked implemented, its manifest entry names the rule
ID, executable owner, fixture, negative/recovery scenario, and fresh-process audit
step. The coverage check fails for an unmapped rule, a fixture that asserts only prose,
or a rule whose final operator output lacks exact IDs and reason codes. At minimum the
matrix must exercise: core plan rollback/idempotency; capture recheck and redaction;
argv execution retry without rerun; exact evidence scope and verification lineage;
review finding revalidation; targeted clarification transitions; deterministic
trace/evidence/gate cursors; and unavailable retained material.

## Exit gate
- all module/core unit and PostgreSQL integration tests pass;
- `npm run test:modules`, definition/catalog checks, lint/typecheck/full tests pass;
- manifest/matrix coverage and all existing strict audits remain green;
- strict Phase 2 evidence audit passes with zero fixture leakage;
- architecture review proves no SDLC/Git branch under production core.
