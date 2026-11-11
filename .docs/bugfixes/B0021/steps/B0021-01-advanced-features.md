# B0021-01 — Investigate and repair `audit.advanced-features`

## Baseline

- Audit: `advanced_features_test.js`
- Aggregate result: failed, exit 1
- First failing step: C1, child `vector command module list --json`
- Observed child result: `INTERNAL_ERROR`, exit 1

## Investigation finding

The aggregate runner passes explicit `--db-*` arguments to the audit entrypoint, but
`advanced_features_test.js` starts nested CLI processes with only inherited environment
and a temporary `.vdbrc.json` containing `localhost:5432/vdb/postgres`. Those child
processes therefore do not use the aggregate fixture connection. Every C1/C2/F0/F1
child invocation fails before command behavior is exercised.

The temporary file is intentionally part of the configuration-file test fixture, so the
repair must preserve its module/configuration-resolution purpose while explicitly
passing the aggregate database contract to each nested CLI process.

## Investigation evidence

- Source inspection: `scripts/test/advanced_features_test.js:24,40`.
- Aggregate log: `audit.log` C1/C2/F0/F1 all return `INTERNAL_ERROR`.
- Aggregate fixture preparation and migration: passed in `audit.log`.

## Investigation commit

Committed as `69d63d1`: `B0021-01 investigate advanced-features database routing`.

## Repair commit

Committed as `1bf507d`: `B0021-01 repair advanced-features database routing`.

Repair: parse explicit audit database arguments and append them to every nested CLI
invocation without removing the deliberate temporary `.vdbrc.json` fixture.

Validation: fresh fixture `b0021-01-...` ran `prepare:test-db`, then the focused audit
passed C1/C2/F0/F1/F2 and all three invariants; teardown/absence passed. The fresh
B0021 aggregate on 2026-09-27 passed all 155 selected audits with zero failures.
