# B0031-01 — Record and repair P9-02 decision coverage

## Contract

The P9-02 owner must continue to derive exact coverage from the authoritative
`decision-adoption.json` register. Every approved decision must be referenced exactly
once by `runtime-reuse-registry.json`; no assertion may be weakened to accommodate
registry drift.

## Reproduction

```bash
npm run audit:phase9-p9-02-reuse -- --strict
```

Observed before the repair:

- `B2` exact adopted-decision coverage failed;
- `P9-D21` was approved in `decision-adoption.json` but missing from every registry
  entry's `decisionIds`;
- all other P9-02 checks passed;
- no runtime/database/provider fixture was involved.

## Required implementation

- Add one `product-application-vocabulary` entry to the runtime-reuse registry.
- Reference the B0025 vocabulary contract and assign `P9-D21` exactly once.
- Keep product-boundary, pre-commit design, relationship governance, and downstream
  readiness ownership distinct.

## Required validation

```bash
npm run audit:phase9-p9-02-reuse -- --strict
npm run check:audit-manifest -- --check
npm run check:audit-matrix-coverage
npm run check:phase9-ledger-consistency
node --input-type=module -e "JSON.parse(await import('node:fs/promises').then(({readFile}) => readFile('/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/runtime-reuse-registry.json', 'utf8'))); console.log('runtime-reuse-registry JSON valid')"
git diff --check
```

## Evidence

- `npm run audit:phase9-p9-02-reuse -- --strict` passed all P9-02 invariants.
- `npm run check:audit-manifest -- --check` passed.
- `npm run check:audit-matrix-coverage` passed.
- `npm run check:phase9-ledger-consistency` passed.
- Runtime-reuse registry JSON parsing, owner syntax, and `git diff --check` passed.

## Status

Proven at the static/contract evidence tier in the B0031-C1 change. The fresh
provider-free aggregate remains required and is owned by B0031-02.
