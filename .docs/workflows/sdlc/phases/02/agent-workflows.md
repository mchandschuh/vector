# Coding-Agent SDLC Workflows

> **Target-state contract — not a runtime capability claim.** Phase 2 is an
> approved design target; its lifecycle commands, promoted schemas, and evidence
> gates are not yet runtime-supported. Until the module catalog marks the required
> definitions `phase-2-enabled` and the command is present in CLI help, an agent
> must treat each `sdlc ...` operation below as planned: it may prepare a dry-run
> input or record an implementation blocker, but must not fabricate a receipt,
> snapshot, evidence, approval, or durable Vector state. Phase 1-supported generic
> records/links remain usable only within their existing contracts.

## Principle
Vector is the durable domain model and evidence ledger; it does not replace source files, Git, CI, issue trackers, or deployment systems. Agents record explicit decisions/observations and retrieve bounded traceable context. Every workflow states what was observed versus inferred.

## Normative contract map

This document specifies agent procedure. The linked documents below govern the
underlying behavior when a detail differs or needs implementation precision.

| Workflow concern | Normative contract |
| --- | --- |
| Command names, inputs, receipts, dry-runs, and provenance | [commands.md](./commands.md) |
| Records, predicates, exact-version identity, and clarification lifecycle | [domain-model.md](./domain-model.md) and [schemas/README.md](./schemas/README.md) |
| Snapshot capture, clean/dirty state, and verification | [snapshot-model.md](./snapshot-model.md) and [data-flows.md](./data-flows.md) |
| Eligibility, staleness, contradictions, scope, and verification | [evidence-model.md](./evidence-model.md) |
| Transaction validation, gates, and failure safety | [validation.md](./validation.md) |
| Privacy, redaction, source authority, and retention | [privacy-retention.md](./privacy-retention.md) |
| Required tests, acceptance workloads, and operator proof | [test-plan.md](./test-plan.md) and [audit-matrix.md](./audit-matrix.md) |

## Execution-contract convention

Each numbered workflow below is an agent procedure, not a narrative suggestion. Before
starting a procedure, resolve the named anchor to a logical ID and its current exact
version, load the bounded context described for that row, and use a dry-run plan when
the operation writes. After a successful write, verify the receipt's correlation ID,
created/unchanged records and links, exact versions, warnings, and persistence state.
On a rejection or unavailable target-state capability, retain the input and reported
IDs in the task dossier and follow the recovery workflow; never invent a successful
receipt.

### Step 0 — capability availability decision

Before any workflow-specific step, inspect the required command family's CLI help and
the installed module catalog/definition status. Proceed with a target-state command
only when its command is present and every required definition is `phase-2-enabled`.
If either check fails, stop the dependent procedure, retain the intended command-file
or dry-run input plus missing command/definition IDs in the dossier, and report
`blocked: target-state capability unavailable`. Generic Phase 1 records/links may be
used only for their existing contracts; they do not substitute for a Phase 2 receipt,
snapshot, evidence, review, approval, or gate result.

### Step 0.1 — command and schema discovery

Before first use of a command family in a task, inspect `vector sdlc <family> --help`
and `vector sdlc <family> <subcommand> --help`, then obtain the published command
introspection schema where available. Record the command/module version and supported
flags or payload shape in the dossier. Construct command-file JSON only from that
schema; if the required flag, schema field, or command-file mode is absent, stop and
report the compatibility block rather than guessing a payload.

## Command-to-workflow coverage

The procedures below use every Phase 2 command family. `Write` means a dry-run precedes
the commit form; `Read` never changes durable state.

| Command family | Workflow(s) | Mode | Required verification |
| --- | --- | --- | --- |
| `requirement plan`, `change plan` | Intake, design, debugging | Write | Planned/created IDs, exact versions, assumptions, open questions |
| `validation plan` | Test planning | Write | Test IDs, criterion `validates` links, uncovered criteria |
| `work implement` | Implementation | Write | Work/artifact IDs and direct traceability only |
| `clarify ask/list/show/answer/cancel/reopen` | Intake through completion | Write/Read | Question IDs, actor, successor version, targeted gate state |
| `snapshot capture/show/verify` | Implementation, execution, review, environment, debugging | Write/Read | Snapshot ID/digest, clean/dirty state, redactions, completeness |
| `git observe`, `git ingest-commit` | Implementation, review, environment | Write | Exact OID/projection or ref-observation identity and warnings |
| `test record`, `build record`, `run ingest` | Execution, debugging | Write | Capture/process/recording status, run/result IDs, exact snapshot |
| `review ingest` | Review, debugging | Write | Review/snapshot IDs, authority, findings, freshness warnings |
| `evidence attest/verify/show` | Execution, review, environment, completion | Write/Read | Envelope/verification IDs, authority, applicability reasons |
| `trace` | Every workflow; especially design, debugging, handoff | Read | Exact anchor resolution, bounds, inclusion/omission warnings |
| `gate check` | Design, test planning, implementation, execution, review, completion | Read | Allowed/blocked/warning sets, reason codes, exact versions |

## Shared agent invocation form

Use command files for multi-record mutations and preserve the same canonical input from
dry run through commit. Every mutation example implies these fields unless the command
contract says the field is in the command-file payload:

```bash
vector sdlc <family> <subcommand> --namespace <namespace> \
  --actor-kind <human|agent|service> --actor-id <actor-id> \
  --correlation-id <correlation-id> --source-idempotency-key <source-key> \
  --command-file <input.json> --json --dry-run

# Commit only the accepted identical input: remove --dry-run and retain all other fields.
```

Read commands use `--namespace`, exact/current anchor selection, deterministic bounds,
and `--json`; gates additionally require `--authority <authority>`. Do not invent flags
that have not been published by the command's help/introspection schema.

### Representative target-state invocations

```bash
# Design and test planning
vector sdlc change plan --namespace payments --actor-kind agent --actor-id architect \
  --correlation-id design-42 --source-idempotency-key design-42-v1 \
  --command-file design.json --json --dry-run
vector sdlc validation plan --namespace payments --actor-kind agent --actor-id tester \
  --correlation-id test-plan-42 --source-idempotency-key test-plan-42-v1 \
  --command-file tests.json --json --dry-run

# Snapshot and CI observation ingestion
vector sdlc snapshot capture . --namespace payments --actor-kind agent --actor-id tester \
  --correlation-id capture-42 --source-idempotency-key capture-42-v1 --json --dry-run
vector sdlc run ingest --namespace payments --actor-kind service --actor-id ci-github \
  --correlation-id run-482 --source-idempotency-key run-482-attempt-1 \
  --command-file run-482.json --json --dry-run

# Review and completion gate
vector sdlc review ingest --namespace payments --actor-kind human --actor-id reviewer-7 \
  --correlation-id review-42 --source-idempotency-key review-42-v1 \
  --command-file review.json --json --dry-run
vector sdlc gate check work-complete work:checkout-impl --namespace payments \
  --actor-kind human --actor-id reviewer-7 --authority release-manager \
  --correlation-id complete-42 --json
```

## Command-specific receipt verification

After a commit command, validate the common receipt fields from the execution
convention **and** the command-specific fields below before updating the dossier.

| Command family | Required receipt/query checks | Do not claim |
| --- | --- | --- |
| Planning / work / clarification | Plan and source IDs, created/unchanged aliases, exact versions, direct links, assumptions, open questions, successor request version | A proposed default is a user answer or a plan is execution evidence |
| Snapshot / Git | Snapshot ID and manifest digest, clean/dirty state, selected inputs, redactions, completeness, projection/ref IDs and warnings | Dirty snapshot is commit proof; a ref name is a snapshot identity |
| `test record` / `build record` | Capture status, process status, recording status, argv digest, retry artifact when needed | External execution and durable recording were atomic |
| `run ingest` | Exact snapshot and executed-test/tool refs, run/result IDs, normalized outcomes, source idempotency result, admitted/rejected claim decisions | A pass supports an unscoped or different-version claim |
| Review | Review and reviewed-snapshot IDs, reviewer authority, finding IDs/dispositions, required revalidation, stale-head warnings | Agent review is human approval or an old review is current |
| Evidence | Envelope/verification IDs, issuer versus ingester/verifier, verification result/tool, exact scope, applicability reasons | Supplied or unsupported material is verified proof |
| Trace / evidence show / gate check | Resolved exact anchor, bounds/cursor, inclusion and omission warnings, state/reason groups or allowed/blocked/warning sets | A read-only result created a durable approval or completion |

For any rejected mutation, verify read-after-rejection non-persistence where the
contract requires it. For `executed but not recorded`, retain the retry artifact and
retry only the ingestion command with its exact source identity.

| Workflow | Entry context and preconditions | Durable output / receipt verification | Successful exit |
| --- | --- | --- | --- |
| 1. Intake | Change/feature anchor, requester, source material, namespace | Requirement/decision/work/test-design plan; exact IDs, versions, assumptions, open questions | Requirements are versioned or missing input is a linked clarification |
| 2. Design | Current requirements, external references, prior decisions, open questions | Decision plus exact `constrains`/`addresses` links; alternatives/rationale retained | Design is linked to its exact targets; only declared gates may remain blocked |
| 3. Test planning | Acceptance criteria, expected environments and failure posture | Test cases and `validates` links; selectors and expected behavior | Each criterion has planned coverage or an explicit uncovered/clarification state |
| 4. Implementation | Work, requirement, decision, artifact, test context; gate check | Artifact traceability and labeled checkpoint snapshot references | Changes are linked to the work without claiming execution evidence |
| 5. Execution | Exact pre-execution snapshot, declared test/tool version and environment | Immutable run/results and scoped evidence assertions; outcome and applicability warnings | Observation is recorded against its exact subjects, including non-passing outcomes |
| 6. Review | Exact reviewed snapshot, reviewer authority, current findings | Review round/findings/disposition linked to that snapshot | Review state is recorded; a changed head requires a new round |
| 7. Environment | Snapshot/run context and allowed external deployment reference | Digests, completeness, redactions, external-reference identity | Context is available without a production-deployment proof claim |
| 8. Debugging | Failing observation, exact snapshot, affected requirement/decision/work/artifact | Preserved failure/contradiction plus remediation decision/change/work | Remediation is traceable; causal claims remain explicit and reviewed |
| 9. Handoff | Stable anchor, current versions, bounded retrieval policy | Machine-readable bundle with inclusion reasons, warnings, and open questions | Receiving agent can verify and reproduce the bounded trace |
| 10. Completion | Work's artifacts, test design, applicable execution evidence, and review state | Gate result listing satisfied criteria and every missing/stale/conflicting condition | Complete only when module policy accepts every required condition |

## Lifecycle-gate matrix

Gates evaluate the current exact versions and return every missing prerequisite and
blocking clarification request/question ID. They do not make ordinary drafting or
generic graph construction unavailable. A rejected gate produces no completion,
approval, or proof claim.

| Gate | Caller / authority | Required state | Clarification behavior | Result |
| --- | --- | --- | --- | --- |
| `design-approve` | Declared design authority | Requirement/version, rationale, alternatives, exact design links | Blocks only questions targeted to this gate | Approved design or structured missing-state report |
| `test-plan-approve` | Declared test-plan authority | Acceptance criteria, planned test selectors, expected behavior/environment | Blocks only targeted required questions | Approved plan or uncovered-criterion/question report |
| `implementation-start` | Implementation agent | Work/requirement/decision context and planned tests | Blocks targeted required open/partial questions | Start permission or request/question IDs for user action |
| `evidence-attest` | Eligible issuer/verifier policy | Exact snapshot, executed test/tool version, permitted source/outcome/scope | Does not infer answers; blocks only targeted questions | Eligible/associated/stale/inapplicable/unverifiable reasons |
| `review-approve` | Human or explicitly authorized reviewer | Exact reviewed snapshot, structured findings, required disposition | Blocks targeted required questions and unresolved required findings | Approval or finding/question report; agent authority stays labeled |
| `work-complete` | Module completion policy | Required artifacts, test design, acceptable exact-snapshot evidence, required review | Blocks targeted questions and all required missing/stale/conflicting evidence | Complete or structured block/warning list |

An actor's kind and ID, correlation/source invocation ID, and declared authority are
mandatory gate inputs. An agent may prepare a proposal, but cannot supply a human
answer, approval, issuer authority, or cryptographic verification by default.

## Recovery and retry procedure

Record the command input, correlation/source invocation ID, exact anchor versions,
external side effect (if any), and error in the task dossier before retrying. A retry
never overwrites an observation or silently turns an external side effect into a
durable fact.

| Condition | Agent action | Durable-state rule | Truthful report |
| --- | --- | --- | --- |
| Required Phase 2 command/capability unavailable | Stop the dependent procedure; retain planned input and name the missing capability | No fabricated record, receipt, or evidence | `blocked: target-state capability unavailable` |
| Dry-run or mutation plan rejected | Correct the reported input/ref/policy error and generate a new dry run | Rejection leaves no durable subset; verify read-after-rejection when applicable | Rejected reason and next input required |
| Capture detects changed worktree inputs | Discard the stale candidate and capture a new snapshot | Never label the earlier candidate as the later state | Previous candidate invalid; new capture required |
| External test/build executes but ingest fails | Preserve redacted retry artifact, result, and source idempotency key; retry ingestion only when inputs remain exact | External execution is not atomic with persistence; do not invent a run | `executed but not recorded`, with retry information |
| Same idempotency key, same canonical payload | Reissue the source request and inspect the existing/new receipt | Reuse is allowed only under the source-idempotency contract | Idempotent retry outcome and exact IDs |
| Same idempotency key, changed payload | Stop and allocate/obtain a new source identity after diagnosis | Conflict is non-destructive; preserve original observation | Idempotency conflict; no update performed |
| Review becomes stale or evidence is inapplicable | Capture/resolve the new exact snapshot; create a new review/run/assertion as needed | Old review/result remains historical and linked | Stale/inapplicable reason; replacement required |
| User answer is required | Report request/question IDs, blocked gates, rationale, and answer choices; wait or draft under declared non-blocking assumptions | Agents cannot self-answer or rewrite history | Clarification block or explicit assumption |

### Workflow recovery index

Apply the shared recovery row before continuing the affected numbered procedure:

| Workflow | Primary recovery conditions |
| --- | --- |
| Intake, design, test planning | Rejected plan; user answer required; idempotency conflict |
| Implementation | Required clarification; rejected traceability plan; changed capture candidate |
| Execution | Changed capture candidate; executed but not recorded; idempotency conflict; inapplicable evidence |
| Review | Rejected review plan; changed head; unresolved required finding |
| Environment | Prohibited/secret capture input; unavailable verification material; rejected evidence envelope |
| Debugging | Failed ingestion; inapplicable/contradictory evidence; executed but not recorded |
| Handoff | Budget exclusion; unavailable retained material; stale anchor/head/review/clarification |
| Completion | Missing, stale, conflicting evidence; unresolved clarification; unavailable gate capability |

## Task-dossier and Vector identifier bridge

The local task dossier coordinates the agent's current delivery; Vector is authoritative
for versioned lifecycle facts, links, snapshots, executions, reviews, and evidence.
The dossier must not restate or upgrade those facts without their exact IDs and receipt
state. For every workflow invocation, record the following fields in the dossier:

| Field | Required value | Authority / update rule |
| --- | --- | --- |
| Request anchors | Change, feature, requirement, decision, and work logical IDs plus exact versions | Vector receipt/query; refresh after a successor version |
| Invocation | Command family, actor kind/ID, correlation ID, source/idempotency key, dry-run or commit status | Command receipt; never infer a successful write |
| Implementation context | Artifact locator/version, repository OID/ref observation, snapshot ID/digest/cleanliness | Vector snapshot/trace receipt; source files and Git remain authoritative for content |
| Validation | Test-case/tool version, selector, environment/config profile, run/result/evidence IDs, applicability | Vector run/evidence receipt; preserve pass/fail/skipped/error distinctions |
| Review and gates | Review/finding IDs, gate name/result, missing/stale/conflicting reasons | Vector review/gate result; re-query after a relevant change |
| Open input | Clarification request/question IDs, blocked gates, assumptions, answer history link | Vector clarification record; chat is only a notification channel |

At handoff or completion, reconcile the dossier against a bounded JSON trace and record
the trace time/watermark. If the dossier and Vector disagree, report the discrepancy as
a block and update the dossier from the authoritative receipt/query; do not repair
history by editing prose alone.

## Privacy, security, and authority checkpoints

Before capture, ingestion, review, or handoff, agents must apply these controls:

| Checkpoint | Required check | Stop condition |
| --- | --- | --- |
| Repository/capture | Confirm trusted repository root; capture only allow-listed config/environment inputs; canonicalize and redact before persistence | Unknown root, prohibited path, secret, raw environment dump, or unredactable input |
| Execution/ingestion | Use argv rather than shell interpolation; apply timeout/output limits; store raw logs externally by locator/digest where policy permits | Secret-bearing output, unsupported source, or missing required digest/configuration context |
| Authority | Declare actor kind/ID; distinguish requester, issuer, ingester, reviewer, and verifier | Agent/service attempts to attribute a human answer/approval or cryptographic verification to itself |
| Review/evidence | Preserve source authority and verification status separately from a claim | Unverified/unsupported material is presented as verified proof |
| Handoff | Include IDs, digests, redacted summaries, and external locators only | Raw logs, secrets, tokens, credentials, or semantic guesses would enter the bundle |

Redaction, rejected input, and authority failures are material findings: retain the
safe diagnostic and remediation path, but never retain the prohibited value itself.

## Evidence-scope procedure

Every planned or executed validation must declare the scope it actually covers; a
passing result is never promoted to whole-requirement fulfillment by implication.

| Stage | Required scope fields | Required outcome when incomplete |
| --- | --- | --- |
| Test planning | Requirement criterion IDs, selector/command, expected behavior, platform/configuration profile, artifact locator/OID scope | Create an uncovered criterion, follow-up test, or clarification; do not use an unspecified “full coverage” label |
| Execution/reporting | Exact snapshot, test/tool version, selector, environment/config digest, actual outcome, declared coverage and exclusions | Ingest the observed scope; pass/fail/skipped/error remains distinct and partial results stay scoped |
| Evidence assertion | Exact claim version, criterion IDs, allowed outcome/source, platform/config/artifact scope, applicability reasons | Mark as associated, stale, inapplicable, or unverifiable when the asserted scope does not match |
| Completion | Required criteria plus their required platform/configuration partitions | Block or warn with the uncovered criterion/scope; report partial completion as partial |

When one test covers multiple criteria, it creates a separate scoped `validates` design
link and evidence assertion for each allowed exact target. When a criterion has no
testable outcome, record its rationale and required alternative evidence explicitly.

## 1. Intake and requirements
1. Resolve/create change request and feature.
2. Create versioned requirements with acceptance criteria and external references.
3. Use `sdlc requirement plan --dry-run` to propose requirement, decisions, work decomposition, and test designs together. Supply namespace, `--actor-kind`, `--actor-id`, correlation/source invocation ID, and `--json`; inspect the deterministic plan before its non-dry-run counterpart.
4. Commit one atomic plan; retain IDs in the agent task dossier.
5. Audit missing rationale/test design before implementation—not passing evidence.
6. When required information is missing, create a `clarification-request` linked to
   the affected change/feature/requirement records. Include all questions raised at
   that checkpoint, stable question IDs, why they matter, answer choices where useful,
   assumptions for non-blocking questions, and the exact gate each required answer blocks.

## 2. Architecture and design
1. Resolve the requirement/change anchor and retrieve bounded requirements, prior
   decisions, dependencies, planned tests, and warnings with `sdlc trace <anchor>
   --json`.
2. Retrieve linked open clarifications and identify those targeted to design approval.
3. Draft alternatives, rationale, constraints, and exact `constrains`/`addresses`
   targets; keep design documents as files or external references rather than opaque
   generated Vector truth.
4. Run `sdlc change plan --dry-run --command-file <design-plan> --json`, inspect exact
   target versions and planned links, then rerun `sdlc change plan --command-file
   <design-plan> --json` to commit the accepted identical plan and retain its receipt.
5. Run `sdlc gate check design-approve <anchor> --actor-kind <kind> --actor-id <id>
   --authority <authority> --json` using the committed exact versions. An agent may
   continue exploratory drafting under explicit assumptions, but cannot silently
   choose a user answer.
6. After a user response, use `sdlc clarify answer <request-id> --actor-kind human
   --actor-id <id> --json`, refresh affected versions, and repeat the gate evaluation.

## 3. Test planning (before implementation)
1. Resolve each acceptance criterion at its exact current version and retrieve
   associated decisions, artifacts, existing tests, and warnings.
2. Identify unknown thresholds, environments, failure posture, or required platforms;
   create linked clarification questions when those inputs are needed.
3. Draft/version one or more test cases with selectors, expected behavior, execution
   environment, declared scope, and `validates` links for each covered criterion.
4. Run `sdlc validation plan --dry-run --command-file <test-plan> --json`, then rerun
   `sdlc validation plan --command-file <test-plan> --json` only for the accepted
   identical plan; record each test/criterion ID and version in the dossier.
5. Run `sdlc gate check test-plan-approve <anchor> --actor-kind <kind> --actor-id <id>
   --authority <authority> --json`; report uncovered criteria and required targeted open
   questions. Do not represent planned tests as passing evidence.

## 4. Implementation
1. Resolve work, requirement, decision, artifact, and planned-test context at exact
   versions, then run `sdlc clarify list <work-or-requirement> --json`.
2. Run `sdlc gate check implementation-start <work> --actor-kind agent --actor-id <id>
   --authority implementation-agent --json`; if a targeted required question is open, return
   its request/question IDs, rationale, options, and blocked gate rather than editing.
3. Edit only after the gate permits work; run `sdlc work implement --dry-run
   --command-file <work-update> --json`, inspect it, then commit the identical plan to
   create/update explicit artifact traceability without asserting execution evidence.
4. At meaningful checkpoints, run `sdlc snapshot capture <path> --dry-run --json`,
   inspect the candidate, then rerun without `--dry-run` to capture a labeled clean or
   dirty snapshot. Do not ingest every edit or commit—only referenced states.
5. Reconcile the changed artifact, work, and snapshot IDs/versions into the dossier;
   refresh context whenever a referenced record receives a successor version.

## 5. Test execution and reporting
1. Resolve the exact test/tool version, declared scope, and requirement/decision claim
   versions; dry-run then commit `sdlc snapshot capture <path>` for the pre-execution
   snapshot.
2. For an agent-run local test, dry-run `sdlc test record -- <argv>` before rerunning it
   without `--dry-run`; for CI/external output, do not rerun the tool—prepare `sdlc run
   ingest --dry-run --command-file <report> --json`.
3. Commit the accepted `sdlc run ingest --command-file <report> --json` (or accepted
   record ingestion) against that exact snapshot, retaining versions, configuration/
   environment digests, and pass/fail/skipped/error distinctions.
4. Propose scoped `supports` or `contradicts` only when policy permits; otherwise
   retain the observation without promoting it to proof.
5. Verify the immutable run/result chain and applicability result, preserve failures
   and reruns, and use source idempotency keys for CI retries rather than destructive
   updates.

## 6. Review
1. Resolve the exact reviewed snapshot/head, targets, reviewer authority, and current
   findings; verify the snapshot before accepting it as review context.
2. Run `sdlc review ingest --dry-run --command-file <review> --json`, inspect it, then
   commit the identical review with reviewer/agent identity, disposition, and structured
   findings against that exact snapshot. Label agent review as agent authority only.
3. For every finding, retain a stable ID, severity, affected exact references, owner,
   disposition, and required revalidation evidence.
4. Link remediation work and its successor snapshot for findings addressed by code or
   configuration changes; keep the finding open until required revalidation is recorded.
5. Run `sdlc gate check review-approve <anchor> --actor-kind <kind> --actor-id <id>
   --authority <authority> --json` to evaluate freshness and approval. A changed head/snapshot, unresolved required
   finding, or policy-required authority requires a replacement round; never mutate a
   prior review to make its approval current.

## 7. Deployment/environment/configuration context
1. Resolve the relevant snapshot/run and the allowed external deployment reference.
2. Run `sdlc snapshot capture <path> --dry-run --command-file <capture-policy> --json`;
   commit the identical plan only when it contains allow-listed configuration, toolchain,
   image, service, and environment digests and no prohibited values.
3. Inspect the persisted context with `sdlc snapshot show <snapshot-id> --json` and run
   `sdlc snapshot verify <snapshot-id> <path> --json` when local inputs are available.
4. For an external deployment artifact, use `sdlc evidence attest --dry-run
   --command-file <external-reference> --json`, then commit the accepted envelope with
   identity, locator, digest, authority, and completeness limitations; use `sdlc evidence
   verify <id> --json` only for supported verification material.
5. Retain digest, redaction, completeness, and verification warnings in the dossier as
   context rather than deployment proof.
6. Report that Phase 2 does not model a federated release/deployment lifecycle and never
   claim production deployment proof solely from a test snapshot.

## 8. Debugging and incident learning
1. Resolve the failing observation, exact snapshot, and affected requirement, decision,
   work, and artifact versions.
2. Run `sdlc run ingest --dry-run --command-file <failure-report> --json`, then commit
   the accepted failure report and any permitted contradiction evidence without
   overwriting prior observations.
3. Run `sdlc evidence show <claim-or-anchor> --exact-version <record-id> --json` and a
   bounded `sdlc trace <anchor> --json`; retain eligible, associated, stale,
   inapplicable, unverifiable, missing, and contradictory findings separately from
   causal hypotheses.
4. Run `sdlc change plan --dry-run --command-file <remediation> --json`, then commit
   the accepted remediation decision/change/work plan with explicit links; do not infer
   a root cause automatically.
5. Capture a successor snapshot and use the same record/ingest/review command forms for
   rerun observations. Preserve the original failure even if a later result passes; if
   external execution recorded no durable run, retry only `sdlc run ingest` using the
   retry artifact and source idempotency key.

## 9. Handoff and context recovery
1. Declare one stable handoff anchor and bounded retrieval policy before collecting
   context.
2. Execute the read-only bundle inputs with one namespace and identical bounds:
   `sdlc trace <anchor> --depth <n> --max-nodes <n> --token-budget <n> --json`,
   `sdlc clarify list <anchor> --json`, `sdlc evidence show <anchor> --json`, and
   `sdlc gate check work-complete <anchor> --actor-kind <kind> --actor-id <id>
   --authority <authority> --json` where completion context is needed.
3. Merge those JSON outputs by qualified logical ID and exact record ID in documented
   command order. Build a machine-readable bundle containing stable IDs, exact versions,
   snapshots, warnings, inclusion reasons, open/partial clarification question IDs,
   assumptions, blocking gates, and answer history; exclude raw logs, secrets, and
   semantic guesses.
4. Record retrieval time/watermark, selection policy/version, budgets, redactions, and
   `omitted-by-budget` items in the bundle and dossier.
5. The receiving agent reruns the bounded JSON trace before editing or approving work;
   refresh rather than merge by assumption when an anchor, head/snapshot, review, or
   clarification has changed.

### Bounded handoff and freshness policy

Build a handoff from one declared anchor with deterministic traversal: exact anchor
versions first, then required gate blockers, open work/clarifications, direct
requirements/decisions/tests/artifacts, and finally applicable plus stale/conflicting
evidence. Deduplicate by logical ID, retain the requested exact version, and enforce
the caller's depth, node, and token budgets. If a bound excludes a required item,
include its ID and an `omitted-by-budget` warning rather than silently dropping it.

The bundle must state anchor IDs/versions, retrieval time, source watermark, selection
policy/version, bounds used, inclusion reasons, redaction decisions, and exact
snapshot/evidence applicability states. The receiving agent reruns the bounded JSON
trace before editing or approving work. It treats the bundle as stale if any anchored
record has a successor, the head/ref observation or snapshot differs, a relevant review
is stale, or a previously open clarification changed; it then refreshes rather than
merging old and new context by assumption.

The handoff bundle is a local, reproducible read composition—not a new durable Phase 2
record or command. Each included object retains its source command, query time, cursor
or watermark, and inclusion reason so a receiver can reproduce or refresh it.

## Canonical workflow examples

These are target-state command sequences. Until Phase 2 is enabled, they are dry-run
design examples only and must end in the target-state blocker described above.

### Happy path: scoped evidence and current review

1. The planner runs `sdlc requirement plan --dry-run --actor-kind agent --actor-id
   planner --json`, verifies `requirement:checkout`, `work:checkout-impl`, criterion
   `checkout-authorized`, and test `test:checkout-authorized` in the plan receipt,
   then commits the identical plan.
2. The implementation agent checks `sdlc clarify list work:checkout-impl --json`,
   finds no gate-targeted required question, and records artifact traceability.
3. The test agent captures `snapshot:abc` (including its digest and dirty/clean state),
   runs the declared test, and ingests `run:101` / `result:101` scoped to
   `checkout-authorized` on `snapshot:abc` and the declared platform profile.
4. Evidence evaluation returns `eligible` only for that exact criterion/version and
   scope; the dossier records the omitted criteria, if any.
5. A human reviewer records `review:55` against `snapshot:abc` with no blocking
   findings. The completion gate may return complete only while required scope and
   snapshot/version conditions still match.

### Blocked path: required clarification before implementation

1. A plan creates `clarification:timeout` with `q_timeout`, rationale, answer options,
   and `implementation-start` as its sole blocked gate; it records a non-required
   assumption separately.
2. `sdlc clarify list work:checkout-impl --json` returns `q_timeout` as open and
   required. The implementation agent returns the request/question IDs, rationale,
   answer options, and blocked gate rather than editing code or choosing a default.
3. A human runs `sdlc clarify answer clarification:timeout --actor-kind human
   --actor-id product-owner --json`, creating a successor request version and, when
   appropriate, an exact linked decision.
4. The agent refreshes the work/requirement/decision versions, reruns the gate, and
   proceeds only if no other targeted required question remains open. The former
   question and answer history remain in the handoff bundle.

## Workflow verification traceability

The Phase 2 implementation is not complete until the following documentation
procedures have executable coverage. The strict audit uses fresh CLI processes and
must prove the stated behavior without treating narrative text as evidence.

| Workflow area | Acceptance workload / required observable | Primary audit concern |
| --- | --- | --- |
| Intake, architecture, and test planning | Machine-readable answer for what is planned, why, and which test covers each exact criterion | Missing rationale, missing test design, open clarification visibility |
| Implementation and snapshots | Exact work/artifact context and tested snapshot, including clean/dirty distinction | Snapshot integrity, secret redaction, unsupported claims |
| Execution and evidence | Exact run/result chain; eligible, stale, contradictory, associated, missing, and unverifiable states | Assertion integrity, applicability, idempotent retry, no cross-version proof |
| Review and completion | Stale approval reason, open findings, required revalidation, and work-without-output report | Review invalidation, completion-policy enforcement, authority boundaries |
| Environment and deployment context | Captured digests/external references without a fabricated deployment proof | Completeness, privacy, authority, external-reference limits |
| Debugging and handoff | Failing observation persists; bounded context includes open questions and inclusion reasons | Contradiction preservation, deterministic bounded trace, no semantic inference |
| Clarification lifecycle | Required question/gate, partial answer history, assumption, and human-only answer attribution | Question integrity, open-required gate, missing-assumption, clarification authority |

Implementation tests must cover both generic and convenience paths and demonstrate
identical schema, policy, applicability, and non-persistence-on-rejection behavior.
See the normative [test plan](./test-plan.md) and [audit matrix](./audit-matrix.md)
for fixture and rule identifiers.

## 10. Completion gate for agent work
1. Resolve the work item and exact current versions of required artifacts, test design,
   execution evidence, reviews, and targeted clarification requests.
2. Run `sdlc gate check work-complete <work> --actor-kind <kind> --actor-id <id>
   --authority <authority> --json` using the module policy and bounded dependency graph.
3. Record every allowed, blocked, and warning condition with exact IDs, versions, and
   reason codes in the dossier.
4. Mark work complete only when policy accepts required artifact links, test design,
   exact-snapshot execution, acceptable results, and required review.
5. When blocked, report missing, stale, conflicting, or unresolved conditions as
   structured output. Draft creation remains permissive; missing evidence is never
   silently inferred as completion.
