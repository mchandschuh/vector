# B0015-01 — Define and implement the shared live credential resolver

## Scope

Make `CLINE_PROVIDER` and `CLINE_API_KEY` the only shared explicit-live credential
inputs. Keep persisted Cline settings as a convenience fallback for ordinary automation,
but expose a fail-closed explicit-live path that cannot be satisfied by a profile or by
legacy role/provider-specific variables.

## Required behavior

- The explicit-live resolver returns provider and API key only from the two shared names.
- Blank or missing shared values fail closed with a stable configuration error.
- Legacy `P8_CLINE_*`, `P9_REQUIREMENT_AUTHOR_*`, `CLINE_PROVIDER_ID`, `CLINE_MODEL_ID`,
  `CLINE_MODEL`, and provider-specific API-key names do not satisfy explicit live mode.
- The ordinary resolver may retain profile fallback for non-live convenience paths, but
  live owners must call the explicit-live path.
- Tests use harmless sentinel values only and never print a real credential.

## Affected artifacts

- `automation/lib/sdk_loader.js`;
- `automation/test/sdk_loader_test.js`;
- shared live configuration references in focused tests.

## Validation

```bash
node automation/test/sdk_loader_test.js
node --check automation/lib/sdk_loader.js
git diff --check
```

Evidence tier: resolver unit/static test. This proves precedence, fail-closed missing
configuration, and legacy-name rejection; it cannot prove provider connectivity.

## Planned commit

`B0015-01: Unify explicit live provider credentials`

## Dependencies

Research baseline only. This step precedes owner changes in B0015-02.

## Implementation status

Implemented in `de841e9`. `node automation/test/sdk_loader_test.js`, Node syntax, and
diff checks passed. No provider was contacted.