# B0016-03 — Implement P9-42 authority negatives, live receipt, and owner handoff

## Original owner

**P9-42 — Requirement-agent authority-negative controls.** Every implementation commit
for this step must include `P9-42` in its commit message, for example:

```text
P9-42: Prove live requirement-author authority negatives and receipt handoff
```

## Scope

Complete the live owner boundary after P9-40 session composition and P9-41 output
validation. Record a receipt only after the host proves the live role’s denied authority,
current-run identity, and teardown.

## Required behavior

- Prove the live role cannot answer human questions, approve risk/architecture, finalize
  requirements, allocate criterion IDs, widen repository/product scope, dispatch work,
  mutate protected state, fabricate evidence, or self-promote P9-54.
- Prefer host/tool/manifest negative controls and read-after-rejection assertions over
  prompt-only claims.
- Record exactly one safe current-run receipt containing owner/provider/model identity,
  bounded session/proposal metadata, authority-negative results, and verified teardown.
- Never include API keys, raw prompts, unrestricted transcript, lease capabilities,
  database credentials, or unrestricted provider output in the receipt or logs.
- Make the P9 live owner return `PASS` only after all required runtime proof succeeds;
  otherwise preserve truthful `BLOCKED`/`NOT PROVEN` behavior.
- Keep P9-54 as the consumer of this evidence, not its implementation owner.

## Validation and delivered commit

```bash
node --check scripts/test/phase9_requirement_author_live_test.js
node --check scripts/test/requirement_author_live_runtime.mjs
npm test -- --run tests/unit/runner/ClineAdapter.test.ts tests/unit/runner/ClineAdapter.host-context.test.ts modules/sdlc/tests/unit/RequirementAuthorProposalService.test.ts
npm run typecheck -- --pretty false
git diff --check
```

Delivered commit: **`P9-42: Prove live requirement-author authority negatives and receipt handoff`**.

Evidence recorded for C3:

- The live owner requires the exact profile/tool deny-by-default authority matrix,
  validator-backed proposal authority, stale lease rejection, foreign-session rejection,
  expired-manifest rejection before SDK creation, and absence of protected semantic rows.
- Teardown returns and verifies fresh PostgreSQL absence for the generated namespace,
  records, targets, queue, attempts, bundles, workers, and profile declaration before a
  receipt can be appended.
- Focused tests passed: 20 tests across adapter, host-context, proposal, and AgentWork
  contracts; typecheck, syntax, and diff checks passed.
- Sourced provider-free runtime smoke passed with one bounded proposal call, all authority
  negatives, zero protected rows, and `teardownAbsent: true`.
- Corrective timeout hardening was added after the first authorized live attempt hung after
  host proposal rejection: `ClineAdapter` now bounds SDK session start and guarantees
  abort/stop/dispose cleanup; a focused timeout regression passed.

Evidence tier: provider-free authority/teardown runtime smoke plus unit/type review. A
provider-free pass cannot satisfy the live receipt or P9-54 promotion criterion.

## Dependencies

B0016-01/P9-40, B0016-02/P9-41, P9-42 authority matrix, B0015 shared credentials, fresh
run/evidence context, disposable fixtures, and explicit operator live authorization.