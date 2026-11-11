# B0016-02 — Implement P9-41 bounded proposal/question transport and validation

## Original owner

**P9-41 — Fake-provider requirement proposal through full Workflow boundary.** Every
implementation commit for this step must include `P9-41` in its commit message, for
example:

```text
P9-41: Route bounded requirement-author live output through host validation
```

## Scope

Connect the bounded live session to the existing proposal/question output contract. The
agent may produce only schema-valid bounded output; deterministic host services retain
validation, persistence, finalization, successor, and human authority.

## Required behavior

- Admit only the exact requirement-author output contract and declared proposal/question
  result shapes.
- Validate output against the attempt-bound context, target, profile, tool manifest, and
  source/idempotency identities before any semantic mutation.
- Persist or route accepted output only through the existing P9-41/P9-52 host services;
  model text, finish reason, or self-reported success is never product truth.
- Reject malformed, out-of-scope, duplicate, stale, foreign, authority-shaped, or
  replay-conflicting output with read-after-rejection proof and no protected mutation.
- Keep fake-provider evidence separate from live-provider receipt evidence.

## Validation and delivered commit

```bash
node --check scripts/test/requirement_author_live_runtime.mjs
node --check scripts/test/phase9_requirement_author_live_test.js
npm test -- --run tests/unit/runner/ClineAdapter.test.ts tests/unit/runner/ClineAdapter.host-context.test.ts modules/sdlc/tests/unit/RequirementAuthorProposalService.test.ts
npm run typecheck -- --pretty false
git diff --check
```

Delivered commit: **`P9-41: Route bounded requirement-author live output through host validation`**.

Evidence recorded for C2:

- `ClineAdapter` passes the active session and attempt identity to the optional host
  validation hook; the existing host API remains backward-compatible.
- The requirement-author host calls `validateRequirementAuthorProposal` and exposes only
  the deterministic non-authoritative receipt; no persistence/finalization path was added.
- Focused tests passed: 20 tests across ClineAdapter, host-context handoff, proposal
  validation, and AgentWork compatibility.
- Sourced provider-free runtime smoke passed one bounded proposal tool call, `accepted`
  status, `deterministic-validation-required` authority, cleanup, and malformed proposal
  rejection (`STATEMENT_REQUIRED`) without semantic mutation.
- TypeScript and syntax checks passed.

Evidence tier: provider-free runtime smoke plus unit/type review. This step does not claim
live provider evidence or P9-54 promotion by itself.

## Dependencies

B0016-01/P9-40 session composition, P9-41 schemas/services, P9-52 validator/materializer
contracts, and the existing human-authority route.