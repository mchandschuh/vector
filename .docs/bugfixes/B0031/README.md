# B0031 — Repair P9-02 decision coverage drift
## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Repair the P9-02 static decision-adoption/runtime-reuse registry after the fresh
provider-free P9-76 promotion aggregate exposed a non-exempt P9-02 failure. Restore
exact one-to-one coverage between approved decisions and authoritative registry entries
without weakening the audit, changing runtime behavior, or treating the repair as
P9-76 promotion evidence.

## Observed defect

The strict P9-02 owner fails only its exact adopted-decision coverage assertion:

```text
all adopted decisions are covered exactly once: FAIL
all other P9-02 assertions: PASS
```

The authoritative decision register contains approved `P9-D21`, introduced by
B0025's product/application vocabulary contract, while the runtime-reuse registry has
no entry referencing `P9-D21`. The registry contains no unknown or duplicate decision
references. The missing ownership is documentation/contract drift, not a runtime or
provider failure.

## Scope

- Add one authoritative `product-application-vocabulary` registry entry owned by the
  B0025/P9-63–P9-66 vocabulary/design boundary.
- Bind `P9-D21` to that entry with its approved product/application vocabulary policy.
- Preserve the exact P9-02 coverage assertion and all fail-closed/non-duplication checks.
- Record focused owner evidence and rerun the provider-free aggregate to invalidate and
  reclassify the previous P9-76 aggregate result.

## Explicit non-goals

- Do not weaken P9-02's exact decision coverage assertion.
- Do not change runtime code, schemas, migrations, provider behavior, or live-owner
  receipt requirements.
- Do not claim P9-76 promotion from a focused P9-02 pass or the standalone B0029 receipt.
- Do not modify or promote P9-77/P9-80.
- Do not alter the unrelated untracked B0030 embedding-lifecycle work.

## Numbered delivery plan

| Commit | Purpose | Affected files | Required evidence | Intended subject |
| --- | --- | --- | --- | --- |
| C1 | Record and repair the missing P9-D21 registry ownership while preserving exact coverage. | runtime-reuse registry; B0031 dossier; current-task dossier | strict P9-02 owner; JSON parse; manifest/matrix/ledger checks; diff check | `B0031-C1: Repair P9-02 decision coverage registry` |
| C2 | Reclassify the invalidated provider-free aggregate after the static repair. | current-task dossier; Phase 09 ledger only if fresh aggregate evidence requires an update | fresh provider-free aggregate with teardown/absence; exact failure classification | `B0031-C2: Revalidate provider-free promotion aggregate` |

## Status

The defect was reproduced, repaired, and proven at the static/contract tier. C2 also
completed the required fresh provider-free aggregate revalidation. The repaired P9-02
owner passed in that aggregate, but the aggregate remains blocked by 18 other
non-exempt failures and two blocks. P9-76 therefore remains `STOP_BLOCKED`; this
bugfix does not claim aggregate or milestone promotion.
