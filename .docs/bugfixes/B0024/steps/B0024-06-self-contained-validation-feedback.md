# B0024-06 — Make validation feedback self-contained and rerun P9-76

## Objective

Ensure an agent can correct an expected validation failure from the returned error response alone. The response must include every bounded adapter-side schema issue, render actionable keyword constraints such as enum values directly in the message, and make P9-76 domain rejection messages self-contained.

## Required work

- Preserve AJV normalized error details needed to explain enum, const, required, additional-property, type, format, pattern, length, item, and numeric constraints.
- Include all bounded schema validation issues in the expected facade failure and render them in the primary message.
- Include explicit allowed values in enum/domain rejection messages; do not require help() or schema lookup for correction.
- Preserve fail-closed behavior for unexpected, authorization, lease, timeout, output, and cleanup failures.
- Add focused tests for multiple schema errors, enum rendering, schema-valid failure envelopes, and P9-76 proposal feedback.
- Rerun the exact provider-backed P9-76 live owner with fresh evidence context and verify receipt/teardown honestly.

## Non-goals

- No P9-80 execution or promotion.
- No unbounded diagnostic payloads, raw provider data, secrets, prompts, or authority expansion.
- No automatic live retries beyond the owner's existing bounded correction budget.

## Planned commit

`B0024-C6 — Make validation feedback self-contained`

## Status

`implemented-unproven` — implementation and focused provider-free evidence are complete. Commit `f18e4ae` passed 42 focused C6/Cline regression tests, typecheck, syntax, strict P8-12, milestone-F, manifest/coverage/ledger/catalog checks, and diff checks. Fresh owner run `b0024-c6-live-1790715945-2124679` reached the provider and two proposal host calls but ended `WORKFLOW_CLINE_SESSION_TIMEOUT`; no receipt was written and teardown verified container/data/evidence absence. P9-76 remains blocked; P9-80 was not executed.
