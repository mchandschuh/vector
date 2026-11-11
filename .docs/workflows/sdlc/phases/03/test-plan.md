# Phase 03 Test Plan and Exit Evidence

## Ownership and test placement

Core temporal behavior lives under `tests/`:

- lifecycle planner/service, interval/correction/query/projection services, contracts,
  repositories, CLI routing, JSONL, and PostgreSQL integration;
- synthetic module fixtures proving definition-driven portability without SDLC imports;
- root strict operator audit scripts only after a user-visible generic command family is
  implemented.

SDLC behavior lives under `modules/sdlc/tests/`:

- temporal declaration catalog/schema tests;
- SDLC validator/audit/view interpretation and exact-evidence `never` controls;
- module command overlays, if any, that consume generic temporal results.

No module test moves into core merely because it uses a carry policy. The core suite
proves policy execution; the module suite proves policy declaration and domain-specific
constraints.

## Core unit coverage

| Area | Required tests |
| --- | --- |
| Interval/value objects | RFC3339 normalization, open/closed bounds, unknown-valid representation/provenance, exclusion from positive valid-time membership, invalid/reversed input rejection, transaction-time ownership |
| Definition policy | Every policy enum, selector normalization, omitted-selector conservative outcome, invalid/unsupported definition rejection, canonical policy snapshot/digest stability after active-definition replacement |
| Lifecycle classifier | `always`, `untilInvalidated`, `revalidate`, `recompute`, and `never`; source/target/both evolution; explicit close/replace/dispute; stable reason/policy provenance |
| Lifecycle applier | exact endpoint preservation, successor lineage, pending support state, correction revision CAS/lineage, captured-policy receipt output, dry-run non-persistence |
| Generic validation | endpoint/cardinality/cycle/duplicate checks on candidate successors; policy/version mismatch; unavailable definition owner; module validation rejection |
| Core façades/commands | normalized parse, error mapping, each nested command help/routing, JSON/human/command-file parity, option aliases, output watermark/scope |
| Projection service | current set calculation excluding unknown-valid rows, canonical fallback, numeric source-sequence lag report, idempotent rebuild, verification mismatch details, no canonical mutation by projection write |
| Transfer | deterministic export ordering, new temporal header/version negotiation, complete import, captured policy digest verification, malformed interval/lineage/never-carry rejection, no persistent partial import |

Every rejected mutating test performs a named read-after-rejection check. Stage fault
tests cover candidate record insertion, each decision type, segment/revision/event
insert, projection update/work enqueue, receipt/idempotency storage, and commit.

## Module and portability tests

1. The checked-in non-SDLC fixture installs one predicate for each carry policy and
   proves identical core transition decisions, atomicity, historical scope, and
   projection behavior without production core edits.
2. SDLC catalog/definition tests declare every selected Phase 03 policy as data and
   prove evidence/execution/review/snapshot predicates use `never`.
3. SDLC validator tests prove it may block a revalidation due to actor/evidence/gate but
   cannot alter the generic decision or persist a segment.
4. SDLC trace/evidence/audit tests prove exact snapshot evidence stays tied to its
   original version across requirement/artifact successor creation.
5. A definition-replacement fixture proves a segment created under an old SDLC or
   synthetic policy returns that captured policy record/digest at historical cuts even
   after a later active definition is installed.

## PostgreSQL integration coverage

- replay every added migration on fresh and Phase-02-shaped databases;
- backfill direct relationship/assertion identity, exact endpoint provenance, known and
  unknown valid-time provenance, and definition versions;
- transactional record transition plus each carry policy; source/target concurrent
  evolution and bounded advisory locking;
- retrospective correction at identical valid time with distinct recorded-time cuts;
- correction/dispute against a stale temporal revision rejects without changing the
  latest revision, and unknown-valid legacy data stays outside explicit valid-time cuts;
- current/projection/canonical query equality at named watermark and explicit lag under
  injected asynchronous projection failure;
- rebuild after incomplete/incorrect projection data; verify that canonical history is
  untouched and exact expected current rows return;
- JSONL temporal round trip and malformed import rollback;
- installed synthetic module and SDLC module fresh-process routing, ensuring no core
  SDLC branch or module transaction handle is introduced;
- check non-overlap/current-revision constraints under concurrent transition and
  correction writers, then verify post-failure canonical/projection state;
- enumerate `RecordService` update, mutation-plan composition, direct/asserted
  relationship mutation, JSONL import/replay, and schema/internal successor seams to
  prove each uses the lifecycle boundary or fails before a successor write.

## Temporal gold fixture

Create `tests/fixtures/sdlc/gold-phase3.json` (plus a synthetic module companion) with
stable, non-overlapping IDs for:

1. source and target record evolution under all five carry policies;
2. `always` successor, `untilInvalidated` unchanged and invalidated controls,
   `revalidate` pending and explicitly authorized controls, and `recompute` work;
3. Phase 1 direct `implements`/`validates` temporalization and Phase 2 asserted
   evidence with exact source/target/snapshot refs;
4. clean/dirty snapshot, run/result/review supports/contradicts controls proving
   `never` carry on changed requirement/artifact/snapshot versions;
5. a correction where the valid time precedes ingestion and a query proves prior versus
   later recorded belief;
6. concurrent source/target successor updates, projection lag, failed rebuild recovery,
   and successful rebuild equivalence;
7. unresolved legacy endpoint and unknown-valid-time controls, visible rather than
   invented and separately reported from matching query/projection rows;
8. fixture namespace teardown and final absence proof;
9. definition version replacement with distinct policy digests, an unavailable current
   owner diagnostic, and a corrupt/missing captured-policy negative control; and
10. a route-completeness inventory where each current writer has a positive temporal
    receipt or a named fail-closed/read-after-rejection control.

## Strict operator audit

When Phase 03 generic commands exist, create
`scripts/test/temporal_lifecycle_test.js` with an npm route such as
`npm run audit:temporal-lifecycle`. It is a fresh-process operator audit, not a wrapper
around Vitest. It declares its positive scope/non-goals and an invariant catalog before
running actual CLI steps.

Minimum invariant/evidence mapping:

| Invariant | Required steps |
| --- | --- |
| `CORE_CARRY_POLICIES_ARE_EXECUTED` | H1–Hn help/routing; B1–B5 one successful core transition for each policy |
| `NEVER_CARRY_IS_NON_PERSISTENT` | B6 exact evidence setup; N1 rejected automatic-carry path; N2 read-after-rejection |
| `BITEMPORAL_CORRECTION_PRESERVES_BELIEF` | B7 correction; B8/B9 same valid cut at before/after recorded time |
| `CURRENT_PROJECTION_IS_REBUILDABLE` | B10 lag/verification; B11 canonical read; B12 rebuild; B13 equality verification |
| `TRANSITION_FAILURE_IS_ATOMIC` | N3 injected/invalid transition; N4 record/segment/event/projection state proof |
| `UNKNOWN_VALID_TIME_IS_NOT_A_MATCH` | B14 unknown-valid canonical query; N5 show it is absent from matching/current rows; B15 labelled indeterminate opt-in |
| `CORRECTION_REVISION_IS_APPEND_ONLY` | B16 correction; N6 stale `--if-revision` rejection; B17 before/after recorded-cut query |
| `HISTORICAL_POLICY_IS_IMMUTABLE` | B18 definition replacement; B19 historical query names old captured record/digest; N7 corrupt/missing digest rejection |
| `TEMPORAL_WRITE_ROUTES_ARE_COMPLETE` | B20 route inventory; B21–Bn one lifecycle receipt per enabled route; N8–Nn fail-closed/read-after-rejection for each unconverted route |
| `FIXTURES_ARE_TORN_DOWN` | T1 explicit deletion; T2 namespace/fixture absence query |

Each step prints its title/purpose, user command and actual invocation, raw stdout and
stderr, expected/actual exit, exact JSON assertions, and contributing invariant IDs.
Strict exit is non-zero for a failed/missing setup, step, assertion, invariant, or
teardown. It does not claim Phase 04 federation, Phase 05 retrieval, or unsupported
external execution as proven.

## Exit evidence

After the final relevant change, the phase gate requires:

1. targeted core and colocated module unit suites, PostgreSQL temporal integrations,
   and synthetic module portability tests;
2. module catalog/definition checks, typecheck, lint, full tests, JSONL transfer tests,
   audit manifest/matrix coverage **extended to include Phase 03 before any row is
   implemented**, and all existing strict audits;
3. the strict temporal lifecycle audit with all named core/SDLC invariants `PROVEN` and
   no fixture leakage; and
4. architecture review that searches production core for `sdlc`, SDLC predicate/type,
   or module-test branches and proves no module receives a transaction/repository or
   lifecycle-write callback.