# Step P9-59 — Product-level architecture-ready evaluator

<!-- PHASE09_EXECUTION_ENVELOPE_START -->
## Execution chain and process guardrails

- **Current step:** P9-59
- **Milestone:** E
- **Predecessor:** P9-58 — `P9-58-architecture-selection-finalization-service.md`
- **Successor:** P9-60 — `P9-60-pre-commit-design-representation-design-spec-decision-schema.md`
- **Full-audit role:** no scheduled aggregate run, subject to the 10-step safety check below.
- **Last scheduled full-audit checkpoint before this step:** P9-54.
- **Next scheduled full-audit checkpoint at/after this step:** P9-64.
- **Live-agent evidence:** not required by this step unless a narrower invariant below explicitly says otherwise.

### Mandatory skill and instruction loading

Before planning, editing, testing, or committing this step:

1. Read `.cline/skills/process/SKILL.md` in full, with particular attention to Sections 1–4, 8, and 9. Section 8 governs the sequential implementation/commit loop for this Phase 09 handoff.
2. Inspect `.cline/skills/**/SKILL.md` and repository instruction files that apply to the components this step will touch; load/read every applicable skill before changing those components. Do not invent a skill path or assume a prior step's loaded context remains current.
3. Read this step file completely, its predecessor's committed evidence/status, and every document listed under **Required reading** below.
4. Inspect the actual implementation/tests/audits before deciding the numbered commit boundaries. The suggested breakdown in this prompt is guidance; the live repository determines the smallest correct commit plan.
5. If this step touches `modules/`, storage, schemas, or persistence, enforce the process skill's module-database boundary: domain modules contribute through generic records/services and do not ship private PostgreSQL DDL.

### Per-step current-task dossier

This step owns a fresh canonical dossier at:

```text
.docs/current-task/
  todo.md
  notes.md
  review.md
```

The predecessor's completed dossier must already be preserved in its final Git commit before these files are replaced for P9-59. Git history is the per-step archive; do not create parallel hidden dossier locations unless an approved repository convention explicitly requires one.

Before implementation, create/replace all three files for **P9-59 only**:

- `todo.md`: identify this exact step file as owner; copy the objective without weakening it; record scope, prerequisites, non-goals, every invariant/use-case obligation, required evidence tier, and a numbered planned-commit ledger. Each planned commit records purpose/outcome, plan steps, affected artifacts, dependencies, exact validation, intended commit message, and status.
- `notes.md`: record design decisions, repository discoveries, assumptions, failed checks, recovery work, blockers, and the most recent qualifying full-audit checkpoint known at step start.
- `review.md`: create the process-skill completion checklist, stable review-finding register, and the complete `Mandatory final transition review` block below. Copy that block into the newly refreshed `review.md` with every checkbox unchecked and `Final disposition: UNSELECTED`; during final review, update the same block in place. Findings that affect blocking/required criteria reopen those criteria and their evidence.

<!-- PHASE09_FINAL_TRANSITION_REVIEW_START -->
### Mandatory final transition review

During the initial refresh of `.docs/current-task/{todo,notes,review}.md`, copy
this complete block into `review.md` with every checkbox unchecked and
`Final disposition: UNSELECTED`. Keep that same block in `review.md` and update
it in place during final review; do not create a replacement disposition
elsewhere.

- [ ] Required implementation/evidence criteria are `proven`.
- [ ] Required tests, audits, regressions, and teardown/absence checks passed.
- [ ] Matrix/manifest ownership and status are updated.
- [ ] Current-task `todo.md`, `notes.md`, and `review.md` record fresh evidence.
- [ ] No unresolved required finding remains.
- [ ] The exact successor step has been identified, or this is the terminal
      Phase 09 step.

**Final disposition:** `UNSELECTED`

**Actual implementation commit hash:** `PENDING`

- [ ] `CONTINUE` — all required criteria are proven; after the final commit,
      immediately open the exact successor in the same run and initialize its
      fresh dossier. For P9-80, record terminal `PHASE09_COMPLETE` instead.
- [ ] `STOP_BLOCKED` — a genuine prerequisite, authority, safety, scope, or
      failed-required-evidence blocker remains after recovery; record the exact
      unmet criterion, owner, recovery attempts, impact, and next corrective
      action, and remain on this step.
- [ ] `STOP_DEFERRED` — an explicitly owned, approved, non-blocking deferral
      remains; record the owner, rationale, successor compatibility, and next
      action. Never use this for missing required evidence.

Before the final commit, record the exact successor (or terminal Phase 09
completion), intended final commit boundary, exact evidence commands,
unresolved finding list, and the reason for any stop disposition. Immediately
after committing, replace `Actual implementation commit hash: PENDING` with
the actual implementation commit hash before executing the selected
disposition. A completed commit is not a stopping condition and is not
permission to stop.

After committing, execute the selected disposition before ending the run. A
blank or unselected disposition, or an unexecuted `CONTINUE`, is a process
failure rather than step completion.
<!-- PHASE09_FINAL_TRANSITION_REVIEW_END -->

Use only the process-skill statuses: `planned`, `implemented-unproven`, `proven`, `blocked`, and `deferred`. After implementation changes, affected criteria become `implemented-unproven` until fresh post-change evidence passes.

### Sequential implementation protocol

Execute this step in the same agent run/conversation unless genuinely blocked:

1. Validate entry conditions and exact predecessor evidence before editing.
2. Write the smallest numbered commit plan into `.docs/current-task/todo.md` **before implementation**.
3. Implement one scoped commit boundary at a time. Add/update focused tests and audits alongside the behavior they prove.
4. Before each commit, inspect `git status`, staged and unstaged diffs, run `git diff --check`, exclude unrelated changes, run the commit's required validation, update the dossier, then create the scoped commit. Normal requested commits do not require another user confirmation.
5. Never push, pull, rebase, reset, clean, discard unrelated changes, or perform another destructive Git operation without explicit user direction/approval.
6. If a failure reveals a defect owned by this step, add a corrective numbered commit and re-run invalidated evidence. If it reveals a stale/broken prerequisite owned by an earlier P9 step, mark this step blocked, return to the earliest owning step for a corrective commit/evidence update, then resume this step; do not hide the prerequisite defect here.
7. Keep long-lived `../todo.md`, `../audit-matrix.md`, decisions, and status documentation synchronized with proven evidence only.

### Full-audit cadence rule

Phase 09 does not rely on the agent remembering Section 8's aggregate-audit cadence. Apply this explicit rule at every step boundary:

- **Never allow more than 10 completed Phase 09 steps since the most recent qualifying full audit suite.** Count completed P9 step files, not commits.
- A qualifying `npm run audit:log-all` performed for any legitimate reason resets the cadence counter.
- P9-21, P9-45, and P9-64 are planned cadence checkpoints. Their cadence run may be skipped only when the dossier/Git evidence shows another qualifying full audit occurred within the preceding 10 completed Phase 09 steps and after the relevant changes it is being relied upon to cover.
- **Milestone promotion gates P9-11, P9-24, P9-35, P9-54, P9-67, P9-76, and P9-80 always run a fresh qualifying full audit suite. A prior full audit never waives a promotion-gate run.** A qualifying promotion-gate full audit resets the cadence counter.
- If completing this step brings the count to exactly 10 since the last qualifying full audit, do not perform any further implementation work until a full audit qualifies. If the exact successor is a planned cadence checkpoint or milestone promotion gate, `CONTINUE` may transition directly into that audit step, but its full audit must run before any further implementation; otherwise run `npm run audit:log-all` before leaving this step. Never begin an 11th non-audit step without a qualifying reset.
- A failed required full audit is blocking except for the two direct permitted blocked rows `audit.phase8-real-agent-javascript` (P8-18) and `audit.phase8-real-agent-python` (P8-19). `audit.phase8-final-gate` is permitted only when its blocker causes are exclusively those two exact audit IDs; an unexplained or additional final-gate cause remains non-exempt. All three rows remain truthfully `BLOCKED`, do not prove live-provider behavior, and do not satisfy any Phase 09 live-agent criterion. Record the cause inspection in `notes.md`/`review.md`; any other failed or blocked audit remains blocking, requires corrective scoped work, and requires a fresh full-suite run after the final relevant change.
- Mock/provider-free and live-agent audits are different scripts/manifest owners. Do not make one audit script dynamically switch between mock and live behavior.

<!-- PHASE09_POSTGRES_TESTING_PROTOCOL_START -->
### PostgreSQL testing, stall recovery, and continuation

For every PostgreSQL-backed validation in this step:

1. Start a fresh disposable fixture; never use an unknown/shared database or existing
   container. Use image `vector-postgres:pg17-age-1.6.0-pgvector-0.8.2`, a unique
   container name, a unique localhost port, and a unique `/tmp` data directory.
2. Source `.env` without printing secrets only for container startup:
   `set -a; . ./.env; set +a`. Start the container with `VDB_POSTGRES_*`, bind the
   unique host port to container port 5432, mount the unique data directory and the
   repository initdb directory read-only, then wait for `pg_isready`.
3. Pass the application connection explicitly on the command line. Do not use
   `VDB_DB_*`, `VDB_POSTGRES_*`, `.vdbrc`, or `.vdbrc.json` to select the audit
   connection. Use the same complete arguments for preparation and the audit:
   `--db-host 127.0.0.1 --db-port <PORT> --db-name <VDB_TEST_DATABASE> --db-user <VDB_POSTGRES_USER> --db-password <VDB_POSTGRES_PASSWORD> --no-db-ssl`.
4. Run `npm run prepare:test-db -- <database CLI arguments>` before the focused
   audit/test. Then run the appropriate script with the same database arguments, or
   run the canonical aggregate `npm run audit:log-all --strict`.
5. Install EXIT/INT/TERM cleanup before starting the fixture. Record only safe
   fixture metadata (container, image, port, data directory, preparation/result,
   and cleanup/absence); never record passwords or other secrets.
6. Verify the container and data directory are absent after teardown. Never stop,
   remove, or alter an unrelated running container or named volume.
7. Before `STOP_BLOCKED`, classify and recover setup failures: source `.env` for
   missing container configuration, choose a new port for collisions, inspect logs and
   recreate the fixture for readiness timeouts, and rerun preparation after a
   minimal bootstrap correction. Reopen the owning criterion for a real audit/test
   failure and rerun invalidated evidence.
8. A failed command, long context, or completed commit boundary is not by itself a
   stop condition. Use `CONTINUE` only after required evidence is fresh and passing.
   Use `STOP_BLOCKED` only for a genuine missing/stale prerequisite, failed required
   evidence after recovery, reserved authority decision, unsafe repository state,
   or scope blocker. Use `STOP_DEFERRED` only for an explicitly owned non-blocking
   deferral. Continue to the exact successor after the current step is proven.

<!-- PHASE09_POSTGRES_TESTING_PROTOCOL_END -->

<!-- PHASE09_EXECUTION_ENVELOPE_END -->


## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P9-59`. Milestone E: **Architecture decisions and product/system design**.

Prerequisites: P9-58 is the minimum direct predecessor; also require any exact prior contracts referenced by this prompt/invariants. Do not proceed from stale or blocked prerequisite evidence.

Planned dedicated audit owner: `audit.phase9.p9-59-product-level-architecture-ready-evaluator`, registered as `workflow.phase9.p9-59` in `../audit-matrix.md` and `scripts/test/phase9_p9_59_architecture_ready_read_only_audit.js` in the central manifest. The older `p9-49` identifier was a stale planning reference; do not register or alias it.

## Required reading

1. [`../planning.md`](../planning.md), [`../decisions.md`](../decisions.md), [`../todo.md`](../todo.md), and [`../audit-matrix.md`](../audit-matrix.md).
2. [`../domain-model.md`](../domain-model.md), [`../use-case-catalog.md`](../use-case-catalog.md), and the specific policy/design document named by this milestone.
3. ../domain-model.md, ../decomposition-model.md, and ../readiness-and-invalidation.md.
4. ../../07/steps for focused explorer/decomposer roles and review; existing decision/design-brief schemas and exact requirement mappings.
5. the accepted Milestone D evidence and P9-54 live promotion result.

## Objective

Implement and prove the single Phase 09 concern **Product-level architecture-ready evaluator** without absorbing adjacent milestone responsibilities. The implementation must preserve the existing Phase 02/06/07/08 authority and evidence boundaries and satisfy every invariant/use-case obligation listed below.

## Invariants to test

- `P9-59-I1`: Architecture readiness cites exact current requirements-ready result, risk state, architecture drivers, required decisions, required spike outcomes, and governing policy/evaluator versions.
- `P9-59-I2`: Missing/unselected/stale decision, unresolved required spike, risk-review blocker, conflicting current inputs, or stale requirements yields fail-closed non-ready state.
- `P9-59-I3`: Ready means architecture inputs are sufficient for downstream design under policy; it does not mean implementation is planned, tested, approved for execution, or evidenced.

## Use cases to test

- `UC-17` / `UC-18` — architecture choices/trade-offs reach ready only after authorized selection.
- `UC-20` — unknown external API can block architecture readiness when material.
- `UC-21`–`UC-23` — privacy/security/high-impact blockers.
- `UC-39` — changed technology selection stales old architecture-ready result.

## Design considerations

- Follow existing readiness-provider patterns: exact input digest, ordered reason codes, immutable evaluation/projection.
- Do not reuse repository-scoped planned-commit readiness vocabulary as if it were product-level architecture readiness.
- Dirty only dependents whose exact inputs changed.

### Resolved P9-59 input identity and boundaries

- P9-22 `requirements-ready` remains a non-persistent deterministic receipt. P9-59 must derive exact current product requirements and issues through generic record/history and governed relationship reads, recompute P9-22 in memory, and embed the resulting immutable receipt/citations/digest; it must not accept a caller-supplied readiness result/boolean or fabricate a durable P9-22 reference.
- Product requirements come only from current exact `feature --decomposes--> requirement` edges and current requirements with `payload.status === 'approved'` whose `sdlc.requirement-finalization.product` points to that exact product version; map `approved` to P9-22’s `status: 'finalized'` DTO. Product planning issues come only from current governed `feature --contains--> planning-issue` edges and issue payloads scoped to that exact product. Stale/ambiguous/wrong-product relations fail closed.
- Architecture drivers and required decisions are discovered from current decision records’ P9-55/P9-57/P9-58 extension provenance and matched to those exact product refs. The readiness consumer cross-checks the exact product, proposal/predecessor, selected alternative, driver/source set, accepted status, and one-and-only-one selected alternative. Conflicts are exact ref/status/set inconsistencies, never natural-language inference.
- The immutable P9-58 accepted decision version is the exact provenance citation for its persisted P9-20 classification, P9-21 policy identity/dependency digest, current source refs, selected choice and separately attributed risk gate. P9-59 applies only P9-21’s fixed closed disposition mapping; unclassified and `require-human-review` block even if P9-58 records named gate attribution. No caller-submitted evaluation, inferred risk acceptance, fabricated P9-21 persistence, or recomputed digest without its exact input preimage is allowed.
- Required-spike outcomes are P9-58’s exact bounded human-reviewed outcomes, matched one-for-one to the selected alternative’s `requiredSpikes`, with every supporting ref still current. This is not host-observed execution or independent validation evidence.
- Use deterministic blocker groups: product/boundary; recomputed requirements-ready blockers; product planning-issue/risk gate; drivers/source set; selected-decision/provenance/conflict; required-spike completeness/freshness. Sort within groups by reason code and exact ref key. Canonical digest/citations cover every governing record/relationship endpoint and policy/evaluator identity.
- Result is immutable and in-memory, with explicit no-authority flags for persistence, approval/risk acceptance, repository binding, Workflow/dispatch, design completion, test readiness, implementation/execution approval/evidence and spike execution. No new record family, DDL, readiness provider, invalidation engine, or downstream work is introduced.

## Suggested numbered commit / delivery breakdown

1. **P9-59.1 — Contract/reuse reconnaissance.** Re-read the authoritative Phase 09 documents and predecessor runtime/audits, inspect the exact schema/provider/service/relationship/CLI surfaces involved, and write down the narrow compatibility decision before editing runtime behavior.
2. **P9-59.2 — Contract and focused tests (test-first).** Define the smallest closed DTO and write focused unit tests before runtime implementation: positive exact recomputation; missing, stale, proposed/unselected or mismatched decisions; risk review/unclassified blockers; missing/stale spike outcomes; conflicting source sets; deterministic order/repeated digest; nested P9-22 receipt; all no-authority flags; and zero writes.
3. **P9-59.3 — Runtime/public-surface implementation.** Implement the row through existing core/module/public façades, exact refs, CAS/mutation plans/relationship definitions/readiness services as applicable; do not introduce private DDL, broad agent authority, or parallel infrastructure.
4. **P9-59.4 — Strict audit owner.** Add/register the dedicated `audit.phase9.p9-59-product-level-architecture-ready-evaluator` owner and package script. Exercise the supported `sdlc architecture ready` CLI/public command against fresh generated records/relationships; compare persisted generic state before/after positive and negative read-only evaluations; prove downstream authority absence and teardown/container/data-directory absence.
5. **P9-59.5 — Agent-boundary proof where applicable.** If this row introduces/uses an agent role, prove the complete existing P8 profile → worker/grant → claim/lease → attempt manifest → bounded context → trusted descriptor → restricted session path with a fake/mock provider. Never use a direct model callback as operational proof.
6. **P9-59.6 — Validation and scoped commit.** Run focused tests, relevant predecessor regressions, schema/catalog/help/matrix checks, strict audit, `git diff --check`, update `../todo.md`/dossier evidence truthfully, and commit only this row's artifacts.

## Operator-audit and evidence requirements

- Use the actual supported CLI/public command surface for operator-visible behavior; do not add a test-only command solely for evidence.
- Preserve canonical idempotency, exact immutable references, stable bounded errors, and named read-after-rejection checks for every rejected mutation.
- Durable PostgreSQL/Git/session fixtures use generated identities, explicit teardown, and final absence queries.
- If an agent participates, keep model output/proposals distinct from finalization, readiness, host-observed execution evidence, review, and acceptance authority.
- Provider-free/mock evidence and live-provider evidence are separate owners. A live-required claim is BLOCKED/NOT PROVEN when its distinct live owner has not run successfully.

## Implementation notes

- Keep this row's runtime ownership narrow. If implementation reveals a missing prerequisite contract, reopen/add it in the earliest owning row rather than expanding this step silently.
- Reuse existing Phase 02/06/07/08 services and schemas when their semantics match; an apparently convenient type/predicate/provider name is not sufficient without schema/endpoint/authority compatibility.
- Update `../audit-matrix.md` only with truthful status after fresh evidence. Aggregate suite success never substitutes for this row's dedicated owner.

## Explicit non-goals

- Component/system design completeness.
- Test-strategy readiness.
- P7 eligible-scoped-work.

## Definition of done

`P9-59` is `proven` only when every invariant above has fresh dedicated evidence at the required tier, the cited use-case slice passes positive and adversarial cases, the implementation respects the stated design considerations/non-goals, operator-visible behavior is demonstrated through the real supported surface, rejection/teardown assertions are clean, relevant predecessor regressions pass, and the scoped commit(s) are documented in the current-task dossier. A gate row additionally requires complete matrix/manifest ownership and an honest promotion decision.
<!-- PHASE09_TRANSITION_PROTOCOL_START -->
Before the final commit, complete the `Mandatory final transition review` block in `.docs/current-task/review.md` using fresh evidence. Select exactly one of `CONTINUE`, `STOP_BLOCKED`, or `STOP_DEFERRED`, record the exact successor or terminal completion, exact commit, exact evidence commands, unresolved findings, and required next action. A completed commit is not a stopping condition; after committing, execute the selected disposition before ending the run.


## Step completion and transition protocol

After the **last** relevant change for P9-59:

1. Re-read this step, `.cline/skills/process/SKILL.md`, and `.docs/current-task/todo.md`/`review.md`.
2. Require every blocking/required criterion and invariant owned by this step to be `proven` with fresh named evidence at the required tier. A lower-tier test cannot stand in for required persistence, CLI/operator, integration, security, full-suite, or live-agent evidence.
3. Resolve every material review finding or mark the affected criterion `blocked`; do not hide findings in prose.
4. Confirm the final diff contains no unrelated scope, `git diff --check` is clean, and long-lived Phase 09 ledger/audit/status documents agree with the dossier.
5. Apply the full-audit cadence rule above. A required aggregate failure prevents continuation except for the two direct permitted blocked rows and a blocked `audit.phase8-final-gate` whose inspected causes are exclusively those two IDs; all rows remain `BLOCKED` and do not satisfy Phase 09 live-agent evidence.
6. Commit the completed step and its final `.docs/current-task/{todo,notes,review}.md` state so the dossier is preserved in Git history before the successor replaces it.

### `CONTINUE`

`CONTINUE` is allowed only when all required criteria are proven, the predecessor/current exact inputs are current, required audits have passed, no unresolved finding blocks the successor, and no reserved human authority decision is being guessed or bypassed.

When all checks below resolve to `CONTINUE`, immediately open `.docs/workflows/sdlc/phases/09/steps/P9-60-pre-commit-design-representation-design-spec-decision-schema.md`, load its required skills/instructions, replace `.docs/current-task/*` with a fresh dossier owned by P9-60, and execute that step under the same Section 8 process. Do **not** ask the user merely for permission to move to the already-approved successor.

### `STOP_BLOCKED`

Stop instead of opening/implementing the successor when any of the following is true:

- a blocking/required criterion is not proven;
- a prerequisite or exact input is missing, stale, incompatible, unauthorized, or contradicted;
- required focused/operator/full-suite/live evidence failed or is unavailable, except for the two direct permitted P8 rows and a final-gate block whose inspected causes are exclusively those two rows; all remain `BLOCKED` and do not waive any Phase 09 live-agent evidence requirement;
- repository state cannot be changed safely without touching unrelated work;
- proceeding requires a new material product/architecture/security/privacy/risk/acceptance decision owned by a human or approved policy;
- fixing the problem would broaden this step beyond its documented ownership/non-goals.

Record the blocker, owner, failed/missing evidence, impact, and concrete next action in `todo.md`, `notes.md`, and when applicable `review.md`; update long-lived Phase 09 status truthfully; then stop. Do not mark the step or milestone complete.

### `STOP_DEFERRED`

A deferred item permits successor execution only when the approved Phase 09 contract explicitly marks it non-blocking for that successor and identifies its owner. Otherwise treat it as blocking. Never silently defer required evidence or behavior merely to keep the chain moving.

<!-- PHASE09_TRANSITION_PROTOCOL_END -->

