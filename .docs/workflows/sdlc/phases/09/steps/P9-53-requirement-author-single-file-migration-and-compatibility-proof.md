# Step P9-53 — Requirement-author single-file migration and compatibility proof

<!-- PHASE09_EXECUTION_ENVELOPE_START -->
## Execution chain and process guardrails

- **Current step:** P9-53
- **Milestone:** D
- **Predecessor:** P9-52 — `P9-52-trusted-validator-materializer-generic-question-route-and-graph-feedback.md`
- **Successor:** P9-54 — `P9-54-milestone-d-promotion-gate-trusted-requirement-agent-entry.md`
- **Full-audit role:** no promotion gate; apply the 10-step cadence rule. P9-45 is the post-P9-35 cadence checkpoint and P9-54 is the Milestone D promotion gate.
- **Live-agent evidence:** not required by this step unless an explicit invariant says otherwise.

Evidence boundary: compatibility and fake-provider success do not satisfy the P9-54 live
requirement-author criterion. Before the gate, use the shared
[`execution-protocol.md`](execution-protocol.md) to configure the role owner, run a fresh
bounded session, validate its receipt and authority negatives, and verify teardown.

### Mandatory skill and instruction loading

Read the process skill, this step, predecessor evidence, applicable repository instructions, and the stable normative design before changes. Preserve generic Workflow authority and the module-database boundary.

### Per-step current-task dossier

Create/replace `.docs/current-task/{todo,notes,review}.md` for P9-53. The predecessor dossier must already be committed. Record scope, exact evidence tier, non-goals, findings, and a numbered commit plan before implementation.

<!-- PHASE09_FINAL_TRANSITION_REVIEW_START -->
### Mandatory final transition review

During the initial refresh, copy
this complete block into `review.md` with every checkbox unchecked and `Final disposition: UNSELECTED`; update
it in place using fresh evidence.

- [ ] Required implementation/evidence criteria are `proven`.
- [ ] Required tests, audits, regressions, and teardown/absence checks passed.
- [ ] Matrix/manifest ownership and status are updated.
- [ ] Current-task dossier records fresh evidence.
- [ ] No unresolved required finding remains.
- [ ] The exact successor has been identified.

**Final disposition:** `UNSELECTED`

**Actual implementation commit hash:** `PENDING`

- [ ] `CONTINUE` — all required criteria are proven; open the exact successor immediately.
- [ ] `STOP_BLOCKED` — record the unmet criterion, owner, recovery attempts, impact, and next action.
- [ ] `STOP_DEFERRED` — record approved owner, rationale, compatibility, and next action.

Before the final commit, record exact evidence commands and unresolved findings. After committing, replace `Actual implementation commit hash: PENDING` with the actual implementation commit hash before executing the disposition. A completed commit is not a stopping condition. After committing, execute the selected disposition and open the exact successor.
<!-- PHASE09_FINAL_TRANSITION_REVIEW_END -->

### PostgreSQL testing, stall recovery, and continuation
<!-- PHASE09_POSTGRES_TESTING_PROTOCOL_START -->
When PostgreSQL evidence is required, start a fresh disposable `vector-postgres:pg17-age-1.6.0-pgvector-0.8.2` fixture with a unique container, host port, and `/tmp` data directory. Source `.env` without printing secrets only for container `VDB_POSTGRES_*` startup values with `set -a; . ./.env; set +a`, wait for `pg_isready`, then run `npm run prepare:test-db -- <explicit --db-host/--db-port/--db-name/--db-user/--db-password/--no-db-ssl arguments>` before the appropriate audit script. Pass the same explicit database arguments to the audit; do not use `VDB_DB_*`, `VDB_POSTGRES_*`, `.vdbrc`, or `.vdbrc.json` for application connection selection. Retain safe metadata only and prove teardown/absence. Recover missing configuration, port collisions, readiness timeouts, and bootstrap failures before `STOP_BLOCKED`; never alter unrelated containers. Resolve to `CONTINUE` only with fresh passing required evidence.
<!-- PHASE09_POSTGRES_TESTING_PROTOCOL_END -->

## Scope and non-goals

This row owns: migrate requirement author through the generic substrate and prove fake-provider compatibility, authority negatives, and progressive human-question behavior.

It must not create module-private DDL, a second queue/readiness authority, direct agent dispatch, human/finalization authority, or a hidden live-provider claim.

## Definition of done

P9-53 is proven only with its dedicated evidence, truthful matrix/manifest status, clean teardown where applicable, relevant regressions, and a scoped committed dossier. A missing prerequisite reopens its earliest owning row; this step never absorbs unrelated runtime work.

<!-- PHASE09_TRANSITION_PROTOCOL_START -->
At completion select exactly one final disposition. `CONTINUE` requires all required criteria, fresh evidence, and immediate execution of the exact successor. `STOP_BLOCKED` records the blocking criterion and remains on this step. `STOP_DEFERRED` cannot hide missing required evidence.
<!-- PHASE09_TRANSITION_PROTOCOL_END -->
