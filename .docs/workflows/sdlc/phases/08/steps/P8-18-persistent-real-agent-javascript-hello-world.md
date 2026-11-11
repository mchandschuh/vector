# Step P8-18 — Prove persistent real-agent JavaScript Hello World

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P8-18`. Workflow mapping: end-to-end §§13, 21–24, 27–28, 35–37,
46–47, 51–55, and 58–59.

Prerequisites: P8-01 through P8-17 are proven with their named strict evidence. P8-18 is an integration proof,
not a substitute for an unimplemented predecessor. It proves the JavaScript reference path with a real bounded
Cline clarification-author and implementor session, then independently dispatches/reviews the observed candidate.
P8-19 separately proves Python; P8-20 alone closes the Phase 08 matrix/gate. If this fixture discovers a missing,
incorrect, or inaccessible P8-02 through P8-17 lifecycle seam, reopen and correct the owning row, rerun its named
evidence, and only then resume this integration proof; never simulate the missing behavior inside P8-18.

P8-18 is **not** a wrapper around `automation/interactive_hello_world.js`. That file is only a process-local Cline
SDK smoke test: it keeps the command and answer in memory and writes only a disposable Git candidate. It must remain
unmodified and cannot provide P8 evidence. This step constructs a fresh durable Vector SDLC graph, reconciles its exact
Workflow targets into durable queue projections, pulls work through the capability-aware runner path, and preserves
Workflow, SDLC, Cline-session, host-observation, ingestion, disposition, and review correlations in one isolated
fixture. Cline is the bounded execution engine; Vector is the durable control plane and evidence authority.

## Required reading

1. [`../todo.md`](../todo.md) P8-18, full dependency chain, all Phase 08 audit invariants, explicit deferrals,
   and P8-19/P8-20 boundaries; final P8-01 through P8-17 contracts/evidence.
2. All P8 step prompts, especially [P8-11](./P8-11-attempt-bound-tool-manifest-and-pull-worker.md) through
   [P8-17](./P8-17-independent-review-target-and-dispatch.md); failures in their dedicated tests/audits must be
   corrected in their owning row before this fixture can be used as evidence.
3. [`../../07/steps/P7-13-hello-world-automation-pipeline.md`](../../07/steps/P7-13-hello-world-automation-pipeline.md),
   [`../../07/audit-matrix.md`](../../07/audit-matrix.md), `scripts/test/phase7_hello_world_test.js`, and
   `scripts/test/phase7_readying_review_test.js` as simulated/reference-fixture contrast.
4. `automation/interactive_hello_world.js`, its helper test, installed `@cline/sdk` documentation/types, and
   P8-12 provider-credential/tool-policy/session telemetry contract. The direct prototype is not durable evidence.
5. P8 runner host/`IsolatedRunner`/`RunnerIngestionCoordinator`, Phase 02 ingestion/traceability, independent
   review, audit manifest/matrix, isolated PostgreSQL/Git fixture, credential-redaction, and teardown conventions.

## Objective

Create one strict fresh-process PostgreSQL/Git **real-agent** audit that proves the complete bounded JavaScript
reference path for the persisted command `build a hello world app`. It must construct the required Vector SDLC graph
through public approved façades, use generic Workflow as the durable coordination/control plane, and invoke Cline only
after a worker has claimed a compatible target and received an exact attempt-bound manifest.

```text
exact supplied SDLC inputs
  → bounded intake mutation plan
  → command / requirement / work-item records
  → clarification-author target registration
  → bounded readiness reconciliation
  → Workflow readiness projection
  → durable Workflow queue
  → capability-aware worker registration
  → one clarification-author claim
  → attempt / lease / context / manifest
  → restricted Cline SDK clarification session
  → validated clarification-request record
  → durable waiting-for-human state
  → active lease retired
  → human inbox read
  → attributed human answer: javascript
  → clarification record successor version
  → successor work-item / execution-package / planned-commit
  → opaque condition satisfied
  → dirty-target notification
  → bounded successor reconciliation
  → successor Workflow queue row
  → fresh capability-matched implementor claim
  → fresh attempt / lease / context / manifest
  → restricted Cline SDK implementor session
  → isolated Git worktree writes index.js
  → host runs node index.js
  → exact host observation: Hello World
  → Phase 02 candidate / snapshot / run / result receipts
  → terminal disposition
  → independent review record and target
  → independent reviewer claim / session / disposition
  → fixture teardown and absence proof
```

The audit proves durable integration and authority partition, not general code-generation quality. It must use a
real configured provider/model only after explicit environment preflight; never print credentials or raw transcript.
A model refusal, timeout, provider outage, nondeterministic answer, missing configured credentials, or unmet bounded
assertion is a failed/blocked audit result—not a reason to simulate Cline, weaken assertion, or promote a row.

Queue rows arise **only** from exact-target readiness reconciliation; this fixture must never insert an arbitrary
`enqueue(task)` row or discover arbitrary domain records. A clarification attempt is immutable and cannot be retargeted
after entering the wait. A valid answer may make only its declared successor eligible for re-evaluation; it does not
make arbitrary work ready. The post-answer implementor must use a fresh attempt, lease, manifest, and Cline session.
Same-session transcript continuation/checkpoint restoration is explicitly out of scope.

## Required durable Vector SDLC graph

Before any Cline invocation, initialize an isolated `p818_` namespace and seed the exact, versioned, human-supplied
inputs required by P8-02/P8-07. The fixture must create and fresh-read the exact references for repository and branch,
product, scope, execution policy, requirement, acceptance criterion, test strategy, originating human actor, and the
bounded raw command. It may not infer a repository, scope, requirement, test, policy, authorization, or acceptance
criterion from `build a hello world app`.

Use the P8-02 bounded intake façade to create or reuse all of the following durable artifacts and their provenance:

- an `external-reference` record whose raw command is exactly `build a hello world app` and whose source is the named
  human actor;
- the bounded `requirement` and `work-item` records, each bound to the exact supplied source records, acceptance
  criterion, branch, correlation ID, source idempotency key, and intake digest; and
- the provenance relationships returned by the intake mutation plan.

The resulting graph must then contain or exactly reference the P8-03/P8-04 profile and worker-grant facts for all three
roles (`sdlc.clarification-author@1`, `sdlc.hello-world-implementor@1`, and `sdlc.independent-reviewer@1`), the P8-07
clarification target/package and execution requirement, repository/branch write scope, explicit JavaScript/Python
language policy, intended human answerer, and immutable successor/package mapping. Profile descriptors contain no
secrets or human-approval authority; the agent receives neither a broad command context nor direct persistence access.

## Required durable control-plane and worker lifecycle

The fixture must compose the trusted runner control façade and P8-11 pull-worker path rather than directly calling
repositories or handing Cline a database-capable context. It must prove this sequence with fresh reads after each
durable transition:

1. Register the exact clarification-author, implementor, and independent-reviewer profiles/capability grants for
   distinct worker identities. Invoke bounded reconciliation for the registered clarification target; prove that its
   readiness projection—not an arbitrary enqueue—creates the first queue row.
2. Pull at most one compatible clarification-author target. Verify selected profile, granted capabilities, exact target,
   and repository scope. Compile only redacted context, assemble its attempt-bound manifest, and start Cline only from
   that selected manifest. Renew the active lease only through bounded host heartbeats.
3. Persist the agent's validated question and enter the generic wait through the control façade. The atomic wait must
   retire the active lease before the human inbox exposes the question. The original attempt remains historical;
   subsequent execution must not retarget or reactivate it.
4. After the attributed human answer, satisfy the declared opaque condition, emit the dependency-scoped dirty
   notification, and invoke bounded reconciliation. Verify that only the declared successor becomes eligible and that
   the runner claims a fresh compatible implementor target with a new attempt, lease, context, manifest, and Cline
   session.
5. Submit the observed candidate outcome through P8-16 terminal disposition. Dispatch P8-17 review through normal
   registration/reconciliation, then claim it only with an independently capability-matched reviewer identity/session.
   No worker, Cline session, module, or agent receives another worker's lease, a raw repository, a storage provider,
   database credentials, or unrestricted `VdbCommandContext`.

## Cline SDK role sessions and authority boundaries

Use `@cline/sdk` directly, not the Cline CLI, for both attempt-bound sessions. The installed `cline` executable may be
used only for a separate operator smoke test; it cannot replace the required manifest, lease, tool, or durable receipt
 correlations. Resolve the live provider/key through `automation/lib/sdk_loader.js`'s explicit resolver: shared
 `CLINE_PROVIDER` and `CLINE_API_KEY` are required, while this owner declares its checked-in model constant. Legacy role,
 model-alias, provider-ID, provider-specific, and persisted-profile values do not satisfy live evidence. Credentials are
 passed only to the in-memory SDK
configuration and are never written to Vector records, manifests, logs, telemetry, prompts, or summaries.

The clarification-author session must use the selected exact clarification profile, declared core-tool allowlist, and
attempt-bound role-tool manifest. It receives only bounded redacted context and may propose exactly one structured
language question under the declared JavaScript/Python policy. It cannot answer, cancel, reopen, approve, create a
successor, assert readiness, execute implementation, self-review, or claim acceptance. The fixture must prove that a
question becomes durable only after P8-13 SDLC validation, not because Cline emitted text or a `finishReason`.

The implementor must be a separate compatible worker identity using the Hello World implementor profile and a fresh SDK
session/manifest. It may act only in the isolated worktree, create exactly `index.js` containing the bounded JavaScript
behavior `console.log("Hello World")`, and use no network, package installation, database access, broad tools,
merge/push/deploy action, or receipt/review/completion forgery. The reviewer is a third distinct profile/worker/session
with read-only review tools. It may recommend an outcome but cannot grant human acceptance.

## Required human wait, answer, and successor assertions

After the clarification-author call, prove all of the following before submitting an answer:

- a durable `clarification-request` exists with one stable question ID, schema-valid text/options/format, exact target,
  profile, session, attempt, wait, condition, and correlation provenance;
- the human inbox read surface exposes that question only to the intended named human actor;
- the attempt is `waiting-for-human`, the wait references the exact target/attempt/condition, and no active lease or
  execution-capable capability remains;
- stale worker heartbeat, context compilation, candidate, complete/fail/release, or session/tool calls fail without
  mutation; and
- no implementor target/queue row is active while the answer is absent.

Submit the answer exclusively through the human-authority service with:

```text
actor.kind = human
actor.id = intendedAnswerer.id
selectedLanguage = javascript
```

Prove that wrong-human and agent actors, unsupported language, stale clarification version, foreign target/wait, and
conflicting source idempotency are rejected with read-after-rejection non-mutation. Identical answer replay is
idempotent. The clarification history must preserve the attributed answer and exact wait/condition link. The answer must
produce newly identified immutable successor work-item, execution-package, and planned-commit records carrying exact
repository, branch, policy, criterion, test, language, and declared `node index.js` validation details. Only the
declared successor is dirtied/reconciled; the original clarification attempt is never resumed or retargeted.

## Required host observation, ingestion, disposition, and review assertions

Execute the implementation through `IsolatedRunner`, `RunnerObservationService`, `RunnerIngestionCoordinator`,
`WorkflowCandidateService`, and existing Phase 02 ingestion façades. The host—not Cline—must capture and persist or
fresh-read candidate OID/identity, changed paths, exact base snapshot, declared command and exit code, bounded/redacted
output, snapshot receipt, run receipt, result receipt, candidate receipt, and repair history where applicable. It must
independently run:

```bash
node index.js
```

and require trimmed output exactly:

```text
Hello World
```

Cline `finishReason`, response text, and agent-claimed success are never candidate or validation evidence.

Pass the host-observed outcome to P8-16 with token-fenced candidate-complete disposition. Prove session
start/end/disposition is separately durable from execution observations, terminal replay is idempotent, stale
capabilities fail without mutation, and an unknown external effect is marked/recovered without repetition. Then invoke
P8-17 to create an immutable redacted review packet, register/reconcile the exact review target, and claim it using the
independent reviewer profile/worker/session. Prove implementor profile/worker/session self-review is rejected, agents
cannot accept, candidate/revision identity is retained, and the reviewer recommendation/disposition is durable.

## Required fixture and evidence contract

Build an explicit opt-in strict fixture (for example `audit:phase8-real-agent-javascript`) with unique namespace,
repository, record/workflow IDs, Cline session correlation IDs, bounded timeout/cost/tool-call budgets, expected model
provider/model identity, safe redacted event log locations, and `try/finally` teardown. Require a dedicated disposable
PostgreSQL database/namespace and temporary Git repository/worktree; never operate on checkout state or shared data.

Use the repository's `automation/lib/sdk_loader.js` for Cline configuration. The live fixture requires shared
`CLINE_PROVIDER` and `CLINE_API_KEY`; its owner script declares the non-secret model constant. The fixture must invoke the
`@cline/sdk` directly so the host can preserve the
attempt-bound session, manifest, tool, lease, and redacted event correlations; the installed `cline` executable may be
used for operator smoke testing but is not the durable P8 runner.

### Offline/default mode

Default/preflight execution must validate fixture availability, P8 module/catalog/definition admission, JavaScript
package contract, environment shape, secret-redaction policy, and isolated-resource prerequisites without contacting a
provider, loading a live Cline runtime, creating fake provider output, or recording live evidence. It must report the
specific missing durable-fixture/provider prerequisite and leave all generated resources absent.

### Explicit live mode

Live execution is opt-in and requires all of the following:

```text
--run-live
P8_PHASE8_DURABLE_FIXTURE=1
CLINE_PROVIDER=...
CLINE_API_KEY=...
```

The durable-fixture marker authorizes only the already-composed Vector SDLC/Workflow fixture described here. It must
never bypass a missing durable implementation, enable the direct prototype, or turn an implementor-only smoke test into
P8 evidence. Missing credentials, provider/model availability, operator cost/network approval, PostgreSQL/Git setup,
or an unmet bounded assertion leaves P8-18 blocked/unproven and must clean up without a promotion claim.

The fixture must perform and assert each named operation using stable `H*`, `B*`, `N*`, `C*`, and `T*` IDs:

- **H1 Graph/preflight:** verify P8 module/definition/catalog admission; explicit SDK provider/model/key availability;
  no secret-bearing log policy; `node index.js` package contract; generated `p818_` identities; and dedicated isolated
  PostgreSQL/Git resources. Prove default mode does not invoke a provider or manufacture live evidence.
- **B1 Intake/graph:** seed exact supplied repository/product/scope/policy/requirement/criterion/test/human inputs;
  invoke P8-02; fresh-read exact command, requirement, work-item, digest/idempotency, and provenance relationships.
- **B2 Clarification queue/claim:** register the exact P8-07 clarification target; invoke P8-08 reconciliation; prove
  projection-created queue row; register a compatible clarification worker; claim exactly one target; compile redacted
  context; assemble an exact manifest; and prove profile/capability/scope correlation.
- **B3 Question/wait:** start restricted real Cline clarification-author through P8-12; accept exactly one P8-13
  schema-valid policy question; fresh-read clarification/inbox/wait/attempt state; prove the lease was atomically
  retired and no implementation work is queued while waiting.
- **B4 Answer/requeue:** submit intended human `javascript` answer through P8-14; prove history, condition, immutable
  successor work/package/planned-commit, dependency-only dirty notification, and bounded reconciliation-created
  successor queue row.
- **B5 Implementation/observation:** register/claim a fresh compatible implementor worker; assemble a new manifest and
  SDK session; create isolated `index.js`; host-run `node index.js` for exact `Hello World`; and fresh-read P8-15
  candidate/snapshot/run/result/candidate receipts and bounded repair evidence where applicable.
- **B6 Disposition/review:** submit P8-16 candidate-complete disposition; create/register/reconcile P8-17 review work;
  claim it with a distinct reviewer profile/worker/session; prove immutable redacted packet, durable recommendation or
  disposition, retained candidate/revision identity, and human-only acceptance authority.
- **N/C:** directly attempt agent answer/cancel/reopen/approve, unlisted/broad tool, missing/stale manifest/token/session,
  retained lease or second claim while waiting, foreign/wrong-human/stale/invalid answer, conflicting idempotency,
  arbitrary queue insertion, implementor self-review, agent claim as evidence, and a second/concurrent repository writer.
  Every rejection requires a fresh read proving no prohibited durable mutation.
- **T:** stop/dispose every SDK session; remove worktrees/repository and safe telemetry; delete only generated fixture
  records/state; and prove absence of all generated filesystem and database resources.

Capture exact safe correlations from command to profile/grant, target/projection, attempt/lease/wait, manifest/session,
clarification/answer/successor, candidate OID/changed paths, Phase 02 receipts/output digest, and review. Redact model
text/tool values unless a bounded question/output assertion requires content; never use transcript prose as authority.
1. **Design the durable graph, fixture, and preflight.** Define exact seed records/relationships, bounded intake input,
   profile/grant/target requirements, generated `p818_` identities, isolated PostgreSQL/Git setup, explicit opt-in SDK
   environment precedence/redaction, bounded model/tool/time/cost limits, safe event summaries, JavaScript package
   contract, and failure/blocked classification. Refuse default/full-suite accidental provider use and document operator
   prerequisites/cleanup. Do not alter the direct prototype.
2. **Compose the durable clarification path.** Use P8-02/P8-07/P8-08/P8-09/P8-11/P8-12 public runner seams to seed,
   register, reconcile, register worker grants, claim one clarification target, compile context, and assemble a manifest.
   Run the real restricted clarification-author Cline SDK session through P8-13; persist exactly one validated question,
   expose it through the human inbox, enter a durable wait, and prove active lease retirement/no retained allocation.
3. **Compose human answer and fresh implementation path.** Submit the named human JavaScript answer through P8-14; assert
   immutable successor records, condition notification, and bounded requeue. Register/claim only the fresh compatible
   implementor successor, create its new manifest/session, and run Cline only in the isolated worktree. Do not prompt an
   agent to forge receipts, review approval, or status claims.
4. **Compose host evidence, terminal lifecycle, and review.** Use P8-15 host observation/Phase 02 ingestion to capture
   candidate/OID/diff/snapshot/run/result facts and independently validate exact `Hello World`. Submit P8-16 disposition,
   then invoke P8-17 exact review packet/target/reconciliation/independent reviewer path. Fresh-read every correlation,
   version, digest, and provenance edge; never infer success from Cline `finishReason` alone.
5. **Add authority-negative, replay, and recovery observations.** Assert every named denial/no-retained-lease/no-second-
   writer invariant with read-after-rejection state checks. Cover idempotent intake/answer/disposition replay and one
   bounded stale/expired/missing-tool path without invalidating the main live evidence. Leave exhaustive unknown-effect
   and crash coverage to P8-16's dedicated audit.
6. **Register, run, and record strict evidence.** Add/maintain audit-manifest/matrix ownership with live-provider
   classification so ordinary offline suites never call a provider. Run the explicit strict fixture against its dedicated
   database/Git location; inspect safe summaries and final absence; rerun affected P8 audits after each harness change;
   and record provider/model/version, start/end time, budget/cost result if available, redacted outcome, and teardown.
7. **Validate and commit.** Run fixture preflight/static helper tests, the explicit strict real-agent JavaScript audit,
   affected P8 regression/audit-manifest/matrix checks, and `git diff --check`; update the dossier with named evidence,
   limitations, and teardown result before committing only P8-18 artifacts. **Proposed commit message:**
6. **Validate and commit.** Run fixture preflight/static helper tests, the explicit strict real-agent JavaScript audit,
   relevant P8 regression/audit-manifest/matrix checks, and `git diff --check`; update the dossier with named evidence,
   limitations, and teardown result before committing only P8-18 artifacts. **Proposed commit message:**
   `P8-18: Prove real-agent JavaScript Hello World`

## Implementation notes

- `scripts/test/phase7_hello_world_test.js` writes the candidate directly and labels its runner simulated; it cannot
  prove P8 Cline, manifest, wait, persistent worker, or session authority. Preserve it as regression context only.
- `automation/interactive_hello_world.js` currently runs Cline locally with broad `enableTools`; it remains an operator
  smoke test. P8-18 must exclusively use P8-12's pinned manifest/core-tool policy and must not modify/cite direct
  prototype cleanup/output as Workflow evidence.
- The fixture is a trusted host/audit composition. Use public service/facade seams for graph construction and runner
  control; do not expose internal repositories to Cline or add direct SQL/queue writes to make the scenario pass.
- Real-agent prompts must be constrained to the existing declared clarification/implementation package. No network,
  model escalation, arbitrary code generation, dynamic tool installation, broad CLI access, or agent-provided evidence
  authority is in fixture scope.

## Explicit non-goals

Do not prove Python, general language support, model quality, autonomous decomposition, transcript continuation,
production deployment, broad fleet/concurrency, notifications/webhooks, remote transport, arbitrary queueing, broad
record discovery, merge/push, or use a model result/passing command as acceptance without persisted host-observed
receipts and independent review. Do not make the direct prototype durable, grant agent database/lease/human-approval
authority, or hide missing/unavailable live evidence.

## Definition of done

`P8-18` is `proven` only when a named strict fresh-process PostgreSQL/Git real-agent JavaScript fixture proves all of
the following with fresh recorded evidence after its final relevant change:

1. A complete bounded Vector SDLC graph with exact human command provenance, supplied scope/policy/requirement/test
   references, profile/capability/worker grants, clarification target registration, and no inferred missing authority.
2. Queue projection solely from fresh readiness reconciliation, capability-matched clarification claim, redacted context,
   attempt-bound manifest, and real restricted clarification-author Cline SDK session.
3. One validated/persisted question, durable human wait with no retained lease, human-inbox visibility, human-attributed
   JavaScript answer, immutable successor/package records, condition notification, and bounded successor requeue.
4. A fresh compatible implementor attempt/lease/manifest/Cline session that creates isolated `index.js`; host-observed
   `node index.js` output exactly `Hello World`; and durable Phase 02 candidate/snapshot/run/result receipts.
5. Token-fenced P8-16 terminal disposition plus P8-17 independently capability-matched review target/packet/claim/
   recommendation or disposition, with no self-review or agent acceptance authority.
6. Named authority-negative, stale/replay/recovery, no-arbitrary-queue, no-second-writer, and agent-claim-non-authority
   checks, each with durable read-after-rejection assertions.
7. Complete `try/finally` teardown and fresh absence proof for generated namespace, records/versions/relationships,
   profile/worker/registration/projection/queue/dirty/attempt/lease/wait/context/manifest/session/candidate/receipt/
   review state, Git repository/worktree, telemetry/event artifacts, and fixture-local Cline state where applicable.
