# B0014-06 — Prove the bounded live requirement-author session

## Scope

Replace the current P9 live-owner configuration placeholder with a fail-closed bounded
requirement-author live-owner boundary under the P9-54 contract, using the existing P9-40,
P9-41, and P9-42 target/manifest/proposal/authority contracts rather than inventing a
second runtime.

## Required live proof

The owner must use the approved shared SDK configuration path, claim an eligible target,
consume pinned/redacted manifest context, use only the declared requirement-author tools,
propose bounded requirements or clarification, and emit a safe session receipt after
host-side validation and teardown.

It must prove that the live role cannot finalize, approve, answer reserved human
questions, dispatch work, mutate protected state, or self-promote P9-54. The mock owner
remains a separate provider-free script and cannot be used as live evidence.

Owner-specific P9 configuration may be supported, but it must be explicitly mapped into
the shared in-memory SDK resolver without duplicating unsafe secret handling. No
credential may appear in the manifest, output, receipt, or documentation.

## Affected artifacts

- `scripts/test/phase9_requirement_author_live_test.js`;
- `scripts/live_audit_evidence.js`;
- requirement-author fixture/helpers and safe receipt validation;
- P9-54 manifest/matrix documentation;
- focused authority-negative and live-owner tests.

## Validation

```bash
npm run audit:phase9-requirement-author-live -- --strict
```

Run only with explicit operator authorization and fresh bounded provider configuration.
Verify session/tool/authority evidence and complete disposable-fixture teardown. Without
authorization or a genuine session, the owner must remain `BLOCKED`/`NOT PROVEN`. The
current implementation preserves that fail-closed result and has not fabricated a receipt.

Evidence tier: fresh live CLI audit with bounded session receipt and teardown. Configuration
presence alone is insufficient.

## C6 implementation status

The live owner now validates the exact requirement-author profile/tool boundary, resolves
P9/P8/CLINE settings without logging credentials, requires current aggregate evidence
context, and remains fail-closed until the existing P9-40/P9-41/P9-42 bounded target,
manifest, Cline session, proposal, authority-negative, and teardown composition actually
runs. The current environment lacks live configuration, so no provider-backed receipt is
claimed.

## Planned commit

`B0014-06: Prove bounded live requirement-author session`

## Dependencies

B0014-01, B0014-02, B0014-05, P9-38 through P9-53 contracts, and an authorized provider,
model, API key, network/cost budget, and disposable database fixture.