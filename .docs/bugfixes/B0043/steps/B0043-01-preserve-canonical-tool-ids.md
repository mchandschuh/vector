# B0043-01 — Preserve canonical Cline tool operation IDs

## Contract

Each model-facing extra tool must retain a provider-safe alias while its description
contains the exact canonical operation ID selected by the attempt manifest. Executing the
alias must still dispatch only through the closure’s canonical host operation ID.

## Required validation

```bash
npx vitest run tests/unit/runner/ClineAdapter.test.ts
npm run typecheck -- --pretty false
node --check scripts/test/phase9_p9_40_full_p8_trust_path_session_composition_test.js
git diff --check
```

Then run P9-40/P9-41/P9-42 with one fresh disposable PostgreSQL fixture and verify teardown.