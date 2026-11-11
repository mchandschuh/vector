# B0007 — Isolated aggregate audit runner and fixture cleanup

## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Make the complete strict aggregate audit reproducible against a fresh bespoke Docker
PostgreSQL fixture through a new `npm run audit:log-all` entrypoint. The runner must
write the complete combined audit output to `/home/michael/src/personal/vector/audit.log`,
prepare the dedicated test database explicitly, preserve the audit exit status, and
prove removal of its unique container and root-owned data directory.

Before that entrypoint may be considered successful, repair the audit-state leakage and
fixture failures that prevent `npm run test:all` from completing on an otherwise healthy
bespoke PostgreSQL 17/AGE/pgvector instance.

## Reproduction evidence

On 2026-09-21, a bespoke fixture using image
`vector-postgres:pg17-age-1.6.0-pgvector-0.8.2`, unique host port `36175`, and unique
data directory `/tmp/vector-full-audit-1790026165-586175-data` passed:

```text
npm run prepare:test-db
```

The aggregate strict audit then ran all 91 manifest scripts and exited `1`:

```text
npm run test:all
Aggregate audit summary
Total: 91; passed: 68; failed: 23; blocked: 0; overall exit: 1.
```

The complete output is retained in `/home/michael/src/personal/vector/audit.log`.
The wrapper removed its container/data directory and wrote status `1` to
`/tmp/vector-full-audit-1790026165-586175.status`.

## Confirmed defects

### B7-R1 resolution — trusted module fixture teardown repaired

Commit `abab9b2` repairs the module-backed fixture boundary without weakening trusted-source
loading. A shared fixture-only helper transitions the temporary `sdlc` installation to
`disabled` while its copied source is still present. The normal fresh CLI namespace deletion
then runs without loading that temporary module, and only afterward is the temporary source
tree removed.

The final focused Docker run on 2026-09-22 proved:

- `sdlc_module_test.js`: namespace deletion/absence (`T1`/`T2`), retained-active missing-source
  rejection (`N3`), negative fixture deletion/absence (`T5`/`T6`), and source absence (`T7`);
- `sdlc_evidence_test.js`: namespace deletion/absence (`T1`/`T2`) and source absence (`T3`);
- no `MODULE_SOURCE_REJECTED` occurred during the repaired teardown path;
- the active missing-source negative still fails closed with `MODULE_SOURCE_REJECTED`;
- the Docker container and data directory were removed after the run.

The duplicate `sdlc clarify answer` registration was repaired by B0007-06 C1. Fresh strict
module runs now install and reload the trusted SDLC module without `REGISTRY_COLLISION`. The
evidence audit's clarification fixture was repaired by B0007-06 C4 to use the current
workflow-aware answer envelope and prove bounded rejection/no mutation when its offline fixture
lacks current Workflow state.

### B7-R1 — Temporary trusted-module source is deleted while its installation remains active

`scripts/test/sdlc_module_test.js` copies `modules/sdlc` under a temporary fixture,
installs that local-path module, and then deletes the namespace before deleting the
temporary source directory. A fresh CLI process for namespace deletion reloads the
persisted active module source. The source no longer exists because the audit's prior
cleanup path/finally has removed it, so startup fails before namespace deletion:

```text
MODULE_SOURCE_REJECTED
sourceLocation: /tmp/vector-sdlc-module-audit-FaJ5lE/modules/sdlc
reason: local module directory does not exist
```

The observed failing operation was T1 namespace deletion. T2 and all later fresh CLI
commands inherited the invalid active installation.

**Required outcome:** module-backed fixture teardown must remove/deactivate its
persisted installation while its trusted source remains available, prove the
installation/source/namespace absence, and only then remove the temporary source.

### B7-R2 — Aggregate audits share persisted module state without an isolation/reset boundary

`scripts/test_all.js` starts every manifest audit with the same `VDB_TEST_DATABASE`.
It does not create a database per audit, reset module installations between audits, or
validate that an audit which installs a temporary local module fully removes it before
the next audit begins.

After the invalid `sdlc` installation, later audits fail at unrelated core command
startup with `MODULE_SOURCE_REJECTED`. The temporal family and core-only semantic-search
audit are contaminated; semantic search explicitly reports active persisted module
installations contaminating its core-only fixture.

**Required outcome:** the aggregate runner must provide an auditable isolation strategy.
The preferred first repair is to make every audit that persists module installations
self-contained and prove that it leaves no active installation. If that cannot isolate
all audit state, add a generic aggregate-runner reset/isolation boundary that is scoped
to the dedicated disposable database and never touches shared/operator data.

### B7-R3 — Reset omits generic Workflow tables, so nominally fresh audit state leaks

#### B7-R3 resolution

Commits `391f5c2` and the B0007-03 evidence commit complete the dedicated reset boundary.
`storage migrate --reset` now drops all 14 generic Workflow tables created by migrations
037–049, including registrations, dirty/readiness/queue projections, attempts, leases,
operations, context bundles, candidates, profiles, workers, waits, runner sessions, and
condition notifications.

The final disposable PostgreSQL audit seeded every table, ran the real reset and `init` CLI
commands, verified zero rows in every table, and reran the P8 worker-registration and
reconciliation audits with exit 0. The reset audit passed 7/7 checks and removed its container
and data directory. Normal namespace cleanup was not changed.

The clean-classification runner ran `storage migrate --reset`, then `init`, before every
failed audit. It still observed the prior P6 lease target/queue row inside P8
reconciliation and non-zero `workflow_target_registrations`/`workflow_queue` counts in
P8 worker registration. The reset table inventory in `storage-migrate.command.ts` omits
the generic Workflow tables introduced by migrations 037–049.

Consequences confirmed in a nominally reset database:

- P8 worker registration N5 reads one foreign target registration and one foreign queue
  row, so it incorrectly reports execution state created by worker admission;
- P8 reconciliation processes a foreign `audit.workflow-lease` target before its own
  generated registrations, changing bounded-batch/unchanged-queue expectations;
- the aggregate run cannot use `storage migrate --reset` as an audit isolation strategy
  until all core-owned generic Workflow tables are included.

**Required outcome:** extend the destructive dedicated-test-database reset inventory for
all generic Workflow tables and add a regression proving that a workflow-producing
fixture leaves a following isolated fixture with no workflow registrations, queue,
attempt, lease, wait, context, candidate, session, or condition-notification rows.

### B7-R4 — Workflow lease audit crashes before producing bounded failure evidence

#### B7-R4 resolution

Commits `326418f` and `833d2e1` repair the P6 audit harness and align its historical fixture
with the explicit legacy claim contract. Claim envelopes are validated before attempt or token
access, assertion exceptions are bounded, and teardown closes storage even after initialization
or claim failures.

The final Docker evidence at `/tmp/b0007-04-c2-1790040714-829772-logs/` proves the normal audit
with exit 0 and all four lease invariants. The injected audit exits 1 as intended with
`WORKFLOW_AUDIT_CLAIM_RECEIPT_INVALID` / `WORKFLOW_CLAIM_RECEIPT_INVALID`, no TypeError, and
successful T1 teardown. The container and data directory were removed.

`scripts/test/phase6_workflow_lease_test.js` fails in B1 with:

```text
TypeError: Cannot read properties of undefined (reading 'state')
```

The audit dereferences `result.attempt.state` after `claim()` returned an unexpected
shape/undefined. This is not a valid operator assertion failure and does not identify
the underlying claim/lease defect.

**Required outcome:** preserve the tested claim result, add a bounded shape/status
assertion before dereference, emit actionable safe diagnostics, and distinguish an
actual Workflow claim failure from an audit-harness crash. Re-run the lease audit in an
uncontaminated bespoke fixture.

### B7-R5 — Duplicate SDLC `sdlc clarify answer` command registration — resolved

Both `audit.sdlc-module` and `audit.sdlc-evidence` reproduce independently in a reset
database. Their trusted module installation succeeds, but the first fresh CLI process
fails before command help/routing with:

```text
REGISTRY_COLLISION
command-name 'sdlc clarify answer'
existing moduleId 'sdlc'; candidate moduleId 'sdlc'
```

This is not the stale-local-source defect: it happens while the copied trusted source
still exists. It indicates that the SDLC module exposes the same command twice through
its static and/or runtime-created command collections.

**Resolution:** B0007-06 C1 (`31a1ea9`) removed the legacy static answer declaration from
`createClarificationCommands()`, retaining the workflow-aware runtime declaration from
`createHumanClarificationAnswerCommands()`. Runtime collision rejection and distinct-source
collision tests remain unchanged. Fresh strict `sdlc_module_test.js` and `sdlc_evidence_test.js`
reruns completed module installation/reload and all clarification/evidence help surfaces without
`REGISTRY_COLLISION`; their generated fixtures and copied sources were torn down.

### B7-R6 — Readiness-dependent P6/P7 fixtures omit or fail to register required provider composition

#### B7-R6 resolution

The historical provider-unavailable classification is stale in the current tree: fresh
PostgreSQL runs pass both readiness-dependent audits. Commit `e2ee54d` adds direct generic
registry resolution assertions to both audit H1 steps for the exact provider IDs, without adding
an SDLC branch to generic Workflow.

Final evidence at `/tmp/b0007-05-c1-1790041003-835066-logs/`:

- P6 automatic fixture exited 0 with H1/B1/B2/N1/T1 and all three invariants proven;
- P7 eligible-scoped-work fixture exited 0 with H1/B1–B5/N1–N5/T1/T2 and all five U1
  invariants proven;
- readiness unit tests passed 6/6, including unavailable and ambiguous provider fail-closed
  cases;
- Docker container and data directory were removed.

The following two audits fail independently in a reset database with
`WORKFLOW_READINESS_PROVIDER_UNAVAILABLE`:

- `audit.phase6-automatic-fixture` fails H1 while preparing its exact policy/PostgreSQL/Git
  fixture; later `submit` dereferences then cascade from the unavailable setup;
- `audit.phase7-eligible-scoped-work` passes H1/B1 but fails B2 because the generic
  service cannot resolve the required readiness provider.

**Required outcome:** inspect each fixture's module registry/composition setup and
register the exact SDLC readiness provider needed by its target. Preserve core's
fail-closed unavailable-provider behavior; this is fixture composition, not a reason to
weaken provider selection.

### B7-R7 — P8 audit expectations/harnesses have drifted from current contracts — resolved

Independent reset reruns establish these distinct audit defects:

- `audit.phase8-clarification-targets`: H1 sees four declared role profiles (clarification
  author, JavaScript implementor, Python implementor, independent reviewer), while the
  assertion still requires exactly three;
- `audit.phase8-human-answer-successor`: B1 crashes by reading
  `clarification.payload.questions[0].answer.language` when that nested answer is absent;
- `audit.phase8-observed-execution`: all host-observation/rejection/teardown steps pass,
  but B3's embedded Phase 02 bridge result does not satisfy the outer invariant's
  H1/B1/B2/N2/N3/T1/B3 mapping; the composition assertion must expose the actual child
  failure rather than merely report a composite `NOT PROVEN` result;
- `audit.phase8-workers`: N5 queries unscoped Workflow execution tables, which contain
  leaked rows until B7-R3 is corrected; after reset correctness, it must prove only the
  generated worker fixture created no execution state;
- `audit.phase8-reconciliation`: its generated target set is affected by leaked Workflow
  registrations until B7-R3 is corrected. The N3 condition-notification/replay and N2
  unchanged-queue assertions need rerun after that correction before a narrower defect
  is asserted.

**Resolution:** B0007-06 C2 (`56d4db2`) updated the four-profile expectation, made the human-answer
envelope assertion bounded, and exposed child bridge exit/failure details while preserving host,
authority, Phase 02, and teardown invariants. Fresh strict P8-07, P8-14, and P8-15 audits passed
with teardown. B0007-06 C4 then aligned the separate SDLC evidence clarification fixture with the
current exact-reference answer envelope; its fresh strict evidence audit passed all invariants.

### B7-R8 — Strict aggregate policy incorrectly treats opt-in P8 live evidence as ordinary offline evidence

Three failures are expected from the provider-free clean run, not provider/runtime
defects:

| Audit | Provider-free result | Required aggregate policy |
| --- | --- | --- |
| `audit.phase8-real-agent-javascript` | preflight proves provider-free boundaries and reports durable/live composition not proven without `--run-live --run-durable` | Do not execute as passing strict aggregate evidence without explicit opt-in/provider procedure. |
| `audit.phase8-real-agent-python` | H2 correctly rejects missing `--run-live`/durable marker/explicit settings | Same opt-in separation. |
| `audit.phase8-final-gate` | N1/N2 correctly fail when independent JavaScript/Python evidence IDs are absent | Invoke only with documented independently recorded evidence IDs, or report it as intentionally unavailable rather than a product defect. |

**Required outcome:** define `audit:log-all` modes explicitly. Its default offline bespoke
database run must either omit provider-required owners with a truthful `not-run` report,
or require explicit operator-provided live-evidence identifiers/opt-in. It must never
manufacture credentials, live evidence, or Phase 08 promotion.

#### B7-R8 resolution

B0007-10 through B0007-13 completed the provider-free boundary without manufacturing
live evidence. The aggregate now reports declared provider prerequisites as `blocked`
with stable reason codes while preserving strict exit `1`; independent implementation
failures remain `failed`. The fresh run proved no independent failures remain.

## Complete classification of the 23 aggregate failures

Fresh bespoke Docker PostgreSQL reruns were performed in two serial diagnostic fixtures
and then in a third fixture reset with `storage migrate --reset`/`init` before each
individual audit. The third run isolated module-install state but exposed B7-R3's
Workflow-table reset gap. Classification follows:

| Aggregate audit | Clean-state result | Classification / owner |
| --- | --- | --- |
| `phase6_workflow_lease_test.js` | fails `TypeError` B1 | B7-R4 harness crash |
| `phase6_automatic_fixture_test.js` | fails H1 `WORKFLOW_READINESS_PROVIDER_UNAVAILABLE` | B7-R6 fixture composition |
| `phase7_eligible_scoped_work_test.js` | fails B2 same provider-unavailable code | B7-R6 fixture composition |
| `phase8_worker_registration_test.js` | fails N5 due foreign Workflow rows | B7-R3 reset gap; then rerun scoped assertion |
| `phase8_clarification_targets_test.js` | historical failure: H1 expected three profiles while four existed | B7-R7 resolved by B0007-06 C2; fresh strict rerun passed |
| `phase8_reconciliation_test.js` | foreign P6 registration participates in batch | B7-R3 reset gap; rerun N2/N3 afterward |
| `phase8_human_answer_successor_test.js` | historical failure: `TypeError` B1 reading absent answer language | B7-R7 resolved by B0007-06 C2; fresh strict rerun passed |
| `phase8_observed_execution_test.js` | historical failure: outer Phase 02 bridge mapping was not proven | B7-R7 resolved by B0007-06 C2; fresh strict rerun passed |
| `phase8_real_agent_javascript_test.js` | provider-free preflight exits strict not-proven | B7-R8 intentional opt-in prerequisite |
| `phase8_final_gate_test.js` | N1/N2 lack independent evidence IDs | B7-R8 intentional opt-in prerequisite |
| `phase8_real_agent_python_test.js` | H2 requires live/durable opt-in | B7-R8 intentional opt-in prerequisite |
| `sdlc_module_test.js` | historical failure: fresh CLI reload hit duplicate command | B7-R5 resolved by B0007-06 C1; fresh strict rerun passed without collision |
| `sdlc_evidence_test.js` | historical failure: duplicate command, then stale clarification fixture | B7-R5/B7-R7 resolved by B0007-06 C1/C4; fresh strict rerun passed |
| `semantic_search_test.js` | passes on clean reset | confirmed B7-R1/B7-R2 cascade only |
| `temporal_command_routing_test.js` | passes on clean reset | confirmed B7-R1/B7-R2 cascade only |
| `temporal_policy_definition_test.js` | passes on clean reset | confirmed B7-R1/B7-R2 cascade only |
| `temporal_interval_test.js` | passes on clean reset | confirmed B7-R1/B7-R2 cascade only |
| `temporal_definition_compatibility_test.js` | passes on clean reset | confirmed B7-R1/B7-R2 cascade only |
| `temporal_query_determinism_test.js` | passes on clean reset | confirmed B7-R1/B7-R2 cascade only |
| `temporal_watermark_ordering_test.js` | passes on clean reset | confirmed B7-R1/B7-R2 cascade only |
| `temporal_portability_test.js` | passes on clean reset | confirmed B7-R1/B7-R2 cascade only |
| `temporal_transfer_test.js` | passes on clean reset | confirmed B7-R1/B7-R2 cascade only |
| `temporal_lifecycle_test.js` | passes on clean reset | confirmed B7-R1/B7-R2 cascade only |

## `audit:log-all` contract

The future script must:

1. source `.env` only to obtain local Docker credentials/default names; never print
   secret values;
2. allocate a unique container name, localhost port, and `/tmp` data directory;
3. use the repository PostgreSQL image and read-only `docker/postgres/initdb` mount;
4. export per-run `VDB_DB_HOST`, `VDB_DB_PORT`, `VDB_DB_NAME`, `VDB_DB_USER`,
   `VDB_DB_PASSWORD`, `VDB_DB_SSL=false`, and `VDB_TEST_DATABASE` only to the
   preparation/audit subprocesses; do not mutate `.env` to encode ephemeral port state;
5. wait with `pg_isready`, then run `npm run prepare:test-db` before `npm run test:all`;
6. write complete stdout/stderr from preparation and the aggregate audit to `audit.log`;
7. preserve the aggregate audit's real exit code even when cleanup runs;
8. use an EXIT/INT/TERM trap that removes the unique container and root-owned data
   directory; verify both are absent and treat cleanup failure as audit failure;
9. not contact a live provider or set P8 live-provider evidence variables implicitly;
10. leave no database, container, directory, status file, or module installation state
    usable as future evidence.

## Boundaries and non-goals

- Do not change normal `npm run test:all` into a Docker launcher or silently migrate a
  database during ordinary CLI use.
- Do not use shared Compose containers, named volumes, or `storage migrate --reset`.
- Do not weaken module source verification, disable persisted-module reload, skip
  teardown assertions, hide audit failures, or treat the log wrapper as proof that the
  aggregate suite passed.
- Do not make Phase 08 live-provider audits pass through simulated/implicit credentials.
- Do not repair triage-required workflow/temporal/P8 failures until they reproduce after
  module-state isolation is proven.

## Numbered steps

1. [Implement the bespoke `audit:log-all` runner](steps/B0007-01-bespoke-audit-log-runner.md).
2. [Repair trusted local-module fixture teardown](steps/B0007-02-module-fixture-teardown.md)
   and prove no persisted module/source state leaks to a fresh CLI process.
3. [Repair generic Workflow reset/isolation](steps/B0007-03-workflow-reset-isolation.md)
   and prove a workflow-backed audit cannot contaminate a following fixture.
4. [Repair the P6 workflow-lease audit harness](steps/B0007-04-workflow-lease-harness.md)
   and establish safe bounded diagnostics.
5. [Repair P6/P7 readiness fixture composition](steps/B0007-05-readiness-fixture-composition.md).
6. [Repair SDLC command collision and stale P8 audit contracts](steps/B0007-06-audit-contract-drift.md).
7. [Define provider-free versus live-evidence aggregate policy](steps/B0007-07-live-evidence-policy.md).
8. [Rerun and close the complete bespoke audit](steps/B0007-08-clean-rerun-and-close.md),
   classifying only failures that remain independent after steps 2–7.
9. [Review implemented steps and commit evidence](steps/B0007-09-review-implemented-steps.md).
10. [Repair the JavaScript real-agent audit loader](steps/B0007-10-javascript-real-agent-loader.md).
11. [Classify provider-free aggregate prerequisites](steps/B0007-11-provider-free-failure-classification.md).
12. [Validate Python live/durable prerequisites](steps/B0007-12-python-live-composition-prerequisites.md).
13. [Run the fresh aggregate and close implementation](steps/B0007-13-fresh-rerun-and-closure.md).
14. [Preserve the P6 automatic-fixture lease during observation](steps/B0007-14-automatic-fixture-lease-validity.md).

## Current status

B0007 implementation is complete and the fresh provider-free aggregate evidence is
documented. The final run executed all 91 audits with 88 passed, 0 failed, and 3
explicitly blocked provider/live prerequisites. The wrapper preserved exit `1` and
verified container/data teardown. Phase 08 promotion remains unclaimed because the
three independent live-evidence outcomes require explicit operator authorization and
fresh provider-backed evidence.

### Final fresh aggregate evidence

- runner container: `vector-audit-log-all-1790100625-1627336`;
- image: `vector-postgres:pg17-age-1.6.0-pgvector-0.8.2`;
- port: `33336`;
- data directory: `/tmp/vector-audit-log-all-1790100625-1627336-data`;
- preparation: passed;
- manifest audits: 91 executed;
- summary: `88 passed, 0 failed, 3 blocked, overall exit 1`;
- blocked owners: JavaScript durable/live opt-in, Python durable/live opt-in, and
  the Phase 08 independent live-evidence final gate;
- cleanup: `container_absent=true data_absent=true`.

`COMPLETED_EVIDENCE_DOCUMENTED` remains reserved for a later explicitly authorized
live-evidence closure; B0007 does not claim that state now.