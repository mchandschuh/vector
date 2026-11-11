# B0012-01 — Use an identifier-safe deterministic requirement identity

## Scope

Change only the SDLC atomic criterion/requirement mutation service and its focused
unit coverage. Do not bypass the governed relationship coordinator or relax the
database provenance constraint.

## Outcome

The requirement logical ID is a deterministic `requirement-` plus lowercase
hexadecimal hash prefix derived from the namespace, product logical ID, and source
idempotency key. Exact retries generate the same plan identity.

## Evidence

- Focused Vitest coverage asserts arbitrary source-key presentation produces a
  stable identifier-safe requirement logical ID.
- The P9-14 strict PostgreSQL owner is the required persistence evidence.