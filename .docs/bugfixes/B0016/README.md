# B0016 — Implement the bounded live requirement-author session
## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Implement the missing bounded live requirement-author session through the original Phase
09 runtime owners, then expose only the resulting proof through the existing P9-54 live
audit owner. Do not repair runtime behavior inside the P9-54 promotion gate.

The implementation must reuse the proven P9-40/P9-41/P9-42 contracts and the existing P8
trust path:

```text
repository-bound eligible target
  -> capability claim / lease
  -> attempt-bound manifest
  -> pinned, redacted context
  -> requirement-author profile/tools
  -> bounded Cline session
  -> host-validated proposal/question
  -> authority-negative checks
  -> current-run redacted receipt
  -> teardown and absence proof
```

## Observed defect

The correctly sourced live owner run now proves its configuration boundary:

```text
PASS H1: live owner is explicitly selected
PASS H2: explicit shared provider/API configuration and owner model are present
PASS H3: current aggregate evidence context is present
PASS B1: exact requirement-author profile and two bounded tools are admitted
BLOCKED P9_REQUIREMENT_AUTHOR_LIVE_SESSION_NOT_IMPLEMENTED
```

The source of `/home/michael/src/personal/vector/scripts/test/phase9_requirement_author_live_test.js`
contains no target claim, manifest/context/session composition, proposal execution, or
authority-negative proof. It deliberately sets `success` to `false` and cannot produce a
live receipt. This is an application/runtime implementation gap, not a configuration or
P9-54 gate defect.

## Original Phase 09 ownership

| B0016 concern | Original owner | Why it owns the work | Required commit-message identifier |
| --- | --- | --- | --- |
| Trust-path target/manifest/context/restricted session composition | P9-40 | P9-40 owns the operational path from eligible repository target through the P8 trust-path restricted session. | `P9-40` |
| Bounded proposal/question output and host validation | P9-41 | P9-41 owns schema-valid requirement-author output, deterministic validation, persistence/finalization separation, and non-mutation rejection. | `P9-41` |
| Authority negatives and live proof boundary | P9-42 | P9-42 owns deny-by-default agent authority, protected-state readback, and proof that model output cannot satisfy finalization, readiness, evidence, or promotion. | `P9-42` |

P9-43 is already recorded as proven and is an integration dependency. Reopen or amend it
only if implementation demonstrates a genuine missing P9-43 contract; do not silently move
P9-43 behavior into B0016. P9-54 remains evidence-only and P9-55 remains unopened.

## Required outcome

1. The live owner invokes the existing P9-40 trust path rather than inventing a second
   target/session runtime or calling the provider directly from a test-only shortcut.
2. The bounded session receives only the exact current target, pinned/redacted context,
   admitted requirement-author profile, and its two declared tools.
3. The host validates a bounded proposal/question through P9-41 services before any
   semantic persistence or successor/finalization effect.
4. P9-42 authority negatives prove that the live role cannot answer human questions,
   approve or finalize requirements, allocate criterion IDs, widen scope, mutate protected
   state, dispatch work, self-capture evidence, or promote P9-54.
5. The owner emits one current-run redacted receipt only after the complete bounded proof,
   with provider identity/model identity but no API key, raw transcript, prompt, lease,
   database credential, or unrestricted provider output.
6. Every disposable PostgreSQL/session/telemetry fixture is torn down and absence is
   verified. A failed, stale, partial, or provider-free run remains `BLOCKED`/`NOT PROVEN`.
7. After the original runtime-owner work is proven, P9-54 is rerun as an evidence-only
   promotion gate. P9-55 opens only if P9-54 independently promotes.

## Scope

- P9-40 trust-path live session composition;
- P9-41 bounded proposal/question execution and host validation;
- P9-42 authority-negative and receipt completion boundary;
- the existing P9 live-owner adapter and focused live/provider-free tests only as needed
  to expose those original contracts;
- fresh owner receipts, fixture teardown, aggregate revalidation, and P9-54 review.

## Non-goals and boundaries

- Do not implement runtime behavior in `phase9_milestone_d_gate_test.js` or otherwise turn
  P9-54 into an implementation owner.
- Do not implement P9-55 or any later architecture/design role.
- Do not rewrite proven P9-40/P9-41/P9-42 semantics merely to make a live script pass.
- Do not bypass Workflow claims, leases, manifests, context redaction, tool admission,
  host validation, human authority, or deterministic finalization services.
- Do not use fake-provider output, persisted Cline profile state, a direct raw SDK smoke
  test, a stale receipt, or configuration presence as live evidence.
- Do not put credentials, raw prompts, transcripts, API keys, database passwords, or
  unrestricted provider output in source, manifests, receipts, logs, or documentation.
- Do not change the B0015 shared `CLINE_PROVIDER`/`CLINE_API_KEY` contract or introduce
  owner-specific credential variables.

## Dependencies and safety constraints

- B0015 commits `de841e9`, `002f7ff`, `55c4659`, and `775965a` provide the shared live
  resolver, owner model constants, manifest allowlist, runbook contract, and evidence
  baseline.
- P9-40, P9-41, P9-42, and P9-43 current dedicated proof must remain available as the
  provider-free/runtime regression baseline.
- Use the repository PostgreSQL image
  `vector-postgres:pg17-age-1.6.0-pgvector-0.8.2`, unique container/port/data paths,
  temporary Git repositories where applicable, and `try/finally` teardown.
- Live provider execution requires explicit operator authorization, sourced shared
  configuration, bounded timeout/cost/tool budgets, fresh run IDs/evidence files, and
  no secret output. No provider execution is required for the documentation commit.
- Any runtime, test, manifest, or evidence-contract change invalidates affected prior
  live evidence and requires fresh reruns.

## Validation contract

Provider-free/runtime validation must include the focused original owners and affected
regressions at their declared tiers. The exact npm script names must be confirmed against
`package.json` before execution; manifest-declared owner commands are authoritative if
aliases differ.

```bash
npm run check:audit-manifest
npm run check:audit-matrix-coverage
node --check scripts/test/phase9_requirement_author_live_test.js
git diff --check
```

Authorized live validation follows the original P9 owners and then the gate:

```bash
set -a; source ./.env; set +a
npm run audit:phase9-requirement-author-live -- --allow-live-agents --strict
npm run audit:log-all --allow-live-agents --strict
npm run audit:phase9-milestone-d-gate -- --strict
```

Live completion requires a genuine current-run provider-backed session, receipt, verified
teardown, zero aggregate failures/blocks, and an independently promoted P9-54. This bugfix
must stop blocked if the provider, runtime, evidence, or teardown boundary fails.

## Numbered steps

1. [Implement P9-40 bounded trust-path live session composition](steps/B0016-01-p9-40-session-composition.md).
2. [Implement P9-41 bounded proposal/question transport and validation](steps/B0016-02-p9-41-proposal-validation.md).
3. [Implement P9-42 authority negatives, live receipt, and owner handoff](steps/B0016-03-p9-42-authority-receipt-handoff.md).

## Implementation plan and current status

B0016 implementation is complete under the original P9-40/P9-41/P9-42 owners. The
sequential implementation commits are:

1. `P9-40: Implement bounded requirement-author session composition` — extend the live
   owner with the existing Workflow claim/manifest/context/runtime/Cline adapter path and
   provider-free composition/teardown checks.
2. `P9-41: Route bounded requirement-author live output through host validation` — connect
   the admitted proposal tool to `validateRequirementAuthorProposal`, keeping accepted
   output proposal-only and rejection non-mutating.
3. `P9-42: Prove live requirement-author authority negatives and receipt handoff` — enforce
   manifest/tool authority negatives, redacted current-run receipt creation, and owner
   teardown proof.
4. `P9-54: Revalidate bounded live evidence and promotion gate` — evidence-only rerun after
   the three implementation commits; this is not a runtime implementation commit. The
   inventory gate ran, but promotion remains blocked because no live receipt exists.

Provider-free implementation evidence is complete. P9-54 remains blocked until fresh
provider-backed owner and aggregate evidence prove the live boundary; P9-55 remains
unopened.

## Host-tool rejection feedback contract

Expected, model-correctable validation failures must be returned as a schema-valid tool
result rather than thrown through the SDK session. The bounded feedback envelope is:

- `status: rejected` and `feedbackVersion: 1`;
- stable `errorCode` and `reasonCode` identifying the failed rule;
- a safe, bounded `message` explaining the failure;
- `retryable`, distinguishing model correction from stale or invalid host context; and
- `correction.field`, `correction.requirement`, and `correction.nextAction` so the agent
  can repair the request without guessing.

Handlers may catch only their declared validation error type and return this envelope.
Authorization, lease, session, infrastructure, and unexpected programming failures remain
exceptions and fail closed. Rejected results are validated against the tool result schema,
do not mutate semantic state, and are returned to the model so it can retry when
`retryable` is true. Tool descriptions and role prompts must state the same validation
rules that the handler enforces.