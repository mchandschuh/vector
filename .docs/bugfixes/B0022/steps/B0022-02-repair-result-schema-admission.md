# B0022-02 — Repair bounded negative result-schema admission

## Contract

Permit the P9-69 test-planner result schema's explicit `executionEvidence: false` declaration without weakening generic descriptor security or authority validation.

## Required behavior

- Accept the exact bounded negative declaration `executionEvidence: { const: false }` in a result schema.
- Reject `executionEvidence: true`, an unconstrained boolean, a non-boolean value, nested unsafe variants, and the same field in request schemas.
- Continue rejecting command, shell, execution-authority, storage, credential, token, URL, endpoint, and other forbidden fields.
- Preserve descriptor identity, source integrity, scope, denied-authority, schema, redaction, and digest validation.

## Affected artifacts

- `src/core/modules/agentToolDefinitions.ts`
- focused module validator tests, following existing repository test conventions

## Required evidence

Unit regression evidence plus strict P9-69 and P9-46 owner evidence after the change. Any changed focused evidence is invalid until rerun after the commit.