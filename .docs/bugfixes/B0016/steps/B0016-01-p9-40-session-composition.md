# B0016-01 — Implement P9-40 bounded trust-path live session composition

## Original owner

**P9-40 — Full P8 trust-path session composition.** Every implementation commit for
this step must include `P9-40` in its commit message, for example:

```text
P9-40: Implement bounded requirement-author session composition
```

## Scope

Replace the P9 live owner’s session placeholder with the existing P9-40/P8 trust path:
eligible repository-bound target, capability-matched claim/lease, exact attempt manifest,
pinned/redacted context, requirement-author profile, declared tools, and one bounded Cline
session.

## Required behavior

- Reuse the existing Workflow/SDLC services and public façades used by the P9-40 owner;
  do not create a parallel target/session runtime.
- Bind every session input to the current target, claim, attempt, profile declaration,
  capability grant, context digest, and manifest/tool digests.
- Enforce bounded context size/source selection and redaction before SDK invocation.
- Reject stale, foreign, expired, unbound, profile-mismatched, capability-mismatched, or
  tool-mismatched requests before provider contact and without semantic mutation.
- Use the B0015 shared provider/key resolver and owner-local model constant only at the
  explicit live boundary. Provider-free/fake tests remain provider-free.
- Ensure cleanup runs on success, provider error, timeout, cancellation, and assertion
  failure.

## Validation and delivered commit

```bash
node --check scripts/test/phase9_requirement_author_live_test.js
node --check scripts/test/requirement_author_live_runtime.mjs
node --import tsx -e "import('./scripts/test/requirement_author_live_runtime.mjs')"
npm run typecheck -- --pretty false
git diff --check
```

Delivered commit: **`P9-40: Implement bounded requirement-author session composition`**.

Evidence recorded for C1:

- Syntax checks passed for the live owner and composition helper.
- The helper export resolved through the repository `tsx` loader.
- TypeScript validation passed.
- Sourced provider-free runtime smoke passed exact target/claim/context/manifest
  composition, two admitted requirement-author tools, no enumerable claim token, a
  completed fake session, and `cleanedUp: true`.
- Direct focused PostgreSQL owner attempts were blocked before setup by missing direct-shell
  database password configuration; the aggregate path sources `.env` and remains the
  authoritative regression path.

Evidence tier: provider-free runtime smoke plus static/type review. This step does not
claim live provider evidence or P9-54 promotion by itself.

## Dependencies

P9-39 proven profile/tool declarations, B0015 shared live configuration, existing P8
claim/manifest/context services, and disposable PostgreSQL fixtures.