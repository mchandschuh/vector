---
title: "BUG: work queue: a stale entry blocks every claim, and completed work can run again"
priority: high
authoredBy: claude-main-session
fromRepository: vector
---


Two defects in claiming work, both reproduced on 2026-12-16 at commit `0316ae1` against a disposable PostgreSQL database, with the real repositories and `WorkflowRunnerControlService`, a stub readiness provider, and the claim that omits the worker-capability filter (`claimNextLegacy`).

**1. One stale entry blocks the queue.** With three queued targets, the one at the head of the queue was made not ready. Five consecutive claims all failed with `WORKFLOW_CLAIM_REVALIDATION_REJECTED`, and neither healthy target was ever claimed. `WorkflowLeaseService.revalidate` throws, the transaction rolls back, and the entry stays active at the head. `claimOne` reconciles only `maxReconcileTargets ?? 1` registrations, and `reconcileBatch` always takes the first ones in sort order, so the stale entry is not corrected.

**2. Completed work can run again.** While a target was leased, a second claim reconciled it and `reconcileInTransaction` put it back in the queue, because it only checks for `completed` and `failed` attempts. After the first attempt completed, the entry was still active. After another target that sorts first was added, the completed target was claimed a second time.

Required behaviour:

- A claim that finds an entry no longer ready takes that entry out of the queue, records the current readiness decision, and goes on to the next entry. A bounded number of entries may be examined per claim.
- A target with a leased attempt is not put back in the queue by reconciliation. A lease that expires or is released still requeues its target, as today.
- A target version with a `completed` or `failed` attempt is never claimed again.
- Integration tests reproduce both defects and fail without the fix.

Out of scope: the declarative dispatch format, the shell executor, and what happens to an attempt marked `executed-not-recorded`.
