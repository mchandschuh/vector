# Phase 09 Test, Audit, and Promotion Plan

## Evidence tiers

| Tier | Purpose |
| --- | --- |
| unit/schema/contract | closed DTO shape, canonicalization, correspondence, policy/default/rejection logic |
| service/module integration | exact refs, idempotency, CAS, mutation plans, relationship governance, provider composition |
| fresh PostgreSQL | durable records/relationships/readiness/projections/human answers, conflict/replay, read-after-rejection, teardown |
| real Git/isolated runner | repository/base identity, candidate/snapshot/validation behavior, rollback/cleanup |
| fake-provider/mock-agent | full P8 profile/claim/manifest/context/restricted-session/tool path without network/provider dependence |
| live-agent | separate opt-in real provider/model evidence; never substitutes for deterministic authority/evidence |
| documentation/static gate | decision adoption, matrix/manifest ownership, non-goals/deferrals, promotion truthfulness |

## Standard operator audit form

Every operator-facing audit should print a stable heading, purpose, exact public CLI command or supported public façade invocation, safe normalized input summary, stdout/stderr/exit status, explicit assertions, and final `PROVEN <INVARIANT>` ownership. Durable fixtures use generated identities, explicit setup, teardown, and post-teardown absence queries. Rejected mutations require read-after-rejection proof.

## Final transition-review evidence

Initial dossier refresh is itself a required documentation control: copy the
owning step's complete `Mandatory final transition review` block into
`.docs/current-task/review.md` with all boxes unchecked and
`Final disposition: UNSELECTED`. During final review, update that same block
in place and record fresh evidence for each item, the exact successor or
terminal completion, exact commit, exact evidence commands, unresolved finding
list, and any stop reason. Select exactly one of `CONTINUE`, `STOP_BLOCKED`, or
`STOP_DEFERRED`; after committing, record the actual commit hash and execute it
before ending the run. A commit alone is not completion.

## Disposable PostgreSQL fixture and stall recovery

All fresh PostgreSQL evidence uses the process-skill disposable fixture contract. Source `.env` without printing secrets (`set -a; . ./.env; set +a`), use image `vector-postgres:pg17-age-1.6.0-pgvector-0.8.2`, allocate a unique container name/localhost port/`/tmp` data directory, bind the repository initdb directory read-only, wait with `pg_isready`, and run `npm run prepare:test-db` before the focused audit/test. The canonical aggregate path is `npm run audit:log-all --strict`; focused owners may use the same fixture shape directly. Export only safe fixture metadata to the dossier: container, image, port, data directory, preparation result, audit result, and cleanup/absence result.

Install an EXIT/INT/TERM cleanup trap before starting a fixture and verify container/data-directory absence afterward. Never stop, remove, or alter an unrelated running container or named volume. If a command fails, classify the first failure before stopping: source `.env` for missing configuration, retry with a new port for collision, inspect logs and recreate the fixture for readiness failure, and rerun preparation after minimal bootstrap correction. A genuine audit/test failure reopens its owning criterion; an environment/setup failure is not `STOP_BLOCKED` until this recovery path is attempted. Continue through the exact step successor once required evidence is fresh; resolve to `CONTINUE` and open that successor, or stop only with documented `STOP_BLOCKED` or `STOP_DEFERRED` conditions.

## Aggregate behavior

`npm run audit:log-all` is provider-free and must run deterministic/PostgreSQL/Git/mock-agent/schema/catalog/help/matrix/manifest/regression owners without contacting a live provider. Live scripts are separate manifest entries and are selected only by `npm run audit:log-all --allow-live-agents`.

A mock script never switches into live mode. A provider-free run may report required live owners `BLOCKED`/`NOT PROVEN`; it must not claim Phase 09 promotion. Live runs record provider/model/profile/configuration provenance without secrets and prove exact teardown of disposable DB/Git/session/provider fixtures.

User-authorized aggregate exception: for Phase 09 cadence/continuation only, `audit.phase8-real-agent-javascript` and `audit.phase8-real-agent-python` may remain `BLOCKED`; `audit.phase8-final-gate` may remain `BLOCKED` only when its inspected causes are exclusively those two exact rows. None may be relabeled PASS or substitute for any required Phase 09 live-agent evidence. Any other failed or blocked audit remains blocking.

## Full-audit cadence across the 70-step chain

Phase 09 encodes the aggregate regression cadence directly in every step. No more than 10 completed P9 step files may exist after the latest qualifying full audit suite. Count steps, not commits. A legitimate successful `npm run audit:log-all` at any point resets the cadence count.

Planned cadence checkpoints are P9-21 and P9-64. They may rely on a different intervening successful full audit only when that run is within the preceding 10 completed Phase 09 steps and is fresh for the changes it is being used to cover. Every step also performs a safety check before continuation so plan edits/corrective work cannot accidentally exceed the 10-step maximum.

Milestone promotion gates are different: P9-11, P9-24, P9-35, P9-54, P9-67, P9-76, and P9-80 **must run a fresh `npm run audit:log-all` and require a qualifying result regardless of how recently another aggregate run passed**. The promotion run resets the cadence counter only after it succeeds.

For live-required milestones D/E/F/G, promotion additionally requires a successful:

```bash
npm run audit:log-all --allow-live-agents
```

The provider-free and live-enabled aggregate runs keep any declared mock/provider-free and live audit owners separate. Individual audit scripts never switch mode based on the live flag. Each live-required milestone declares its own required live owner; a dedicated mock owner is required only when that milestone's definition says so. For P9-76, the dedicated live test-planner/test-generation owner is required and a dedicated mock test-planner owner is optional. Missing live-provider evidence leaves the gate blocked/not-proven.

## Milestone promotion requirements

- A/B/C: provider-free complete proof required.
- D: separate live requirement-author proof required.
- E: separate live architecture-proposal proof required.
- F: separate live test-planner/test-generation proof required.
- G: separate live end-to-end planning/decomposition handoff proof required.

Each gate checks completeness/correctness of its commits, matrix/manifest ownership, actual operator-facing CLI/public behavior, negative authority tests, regression impact, teardown, and freshness after the final relevant edit. A gate is evidence-only.

## Stall diagnosis checklist

Before declaring Phase 09 stalled, inspect: `.env` loading; `VDB_DB_*` application configuration; Docker image availability; unique port allocation; `pg_isready`; migration/bootstrap output; persisted module/source teardown; generated fixture cleanup; the first failing audit step; and whether the current dossier was reopened after a corrective attempt. Do not convert an ambient-configuration error, stale shared fixture, or recoverable harness setup failure into a product blocker.

## Adversarial baseline

Include invented user/regulation/integration/criterion/policy; assumption promoted to human decision; wrong-human/product/version answers; stale/replayed/conflicting idempotency keys; broad/duplicate/out-of-order questions; unsafe defaulting; technology selection without drivers/tradeoffs; security/privacy obligation without verification; design without interface/state/error behavior; oversized/cyclic/cross-repository decomposition; stale downstream dispatch; model output treated as approval/evidence; high-risk auto-dispatch; agent DB/repository/approval authority; relationship endpoint incompatibility; concurrent criterion allocation; atomic compound failure; and fixture state leakage.
