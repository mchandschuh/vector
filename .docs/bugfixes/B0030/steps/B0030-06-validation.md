# B0030-06 — Validate the embedding repair and recomputation workflow

## Objective

Prove lifecycle consistency, reconciliation correctness, compiled command availability, and
operator-level recomputation against a fresh PostgreSQL fixture.

## Required validation

Focused checks should include commands equivalent to:

```bash
npm test -- --run <embedding lifecycle tests>
npm test -- --run <embedding reconciliation tests>
npm test -- --run <compiled CLI discovery tests>
npm run build
node ./bin/vector.js embeddings --help
node ./bin/vector.js embeddings status --help
node ./bin/vector.js embeddings recompute --dry-run --namespace janus --json
npm run typecheck
npm run lint
git diff --check
```

The fresh PostgreSQL integration fixture must seed at least:

- missing vector;
- failed record with pending queue;
- failed record with no queue;
- pending queue with failed record;
- completed state with missing identity;
- completed queue with missing vector;
- stale lease;
- excluded system/internal record;
- non-current version in all-version mode.

## Required assertions

After supported recomputation:

```text
all required vectors exist
all required identity fields exist
record and queue states agree
no duplicate queue rows exist
excluded records are explicitly reported
dry-run did not mutate state
provider failure remains retryable or terminal consistently
```

The repaired Janus namespace may be used as an operational verification target, but it does
not replace a fresh fixture proving the defect and repair behavior.

## Completion evidence

Before closing B0030, record focused test results, fresh PostgreSQL integration results,
compiled CLI discovery/help results, dry-run and real recomputation results, typecheck/build/
lint/diff checks, provider or policy limitations, final B0030 commit IDs, and repository status.

## Planned commit

`B0030-C6: Validate embedding repair and recomputation workflow`

## Status

`proven` in C6. Final B0030-focused unit validation passed 79/79. Full typecheck, lint, build,
script syntax, compiled discovery audit, and `git diff --check` passed. Fresh PostgreSQL owner
`b0030-c6-postgres-1790799887-3550285` passed 9/9 across queue lifecycle/concurrency,
prior-vector retention, reconciliation, and recompute integration; container/data teardown
absence was verified. Fresh compiled recompute audit owner
`b0030-c6-audit-1790799948-3555153` passed H1/B1/B2 and teardown absence.

The repository-wide `npm test -- --reporter=dot` completed with 306 files/1,526 tests passed,
2 skipped, and 44 unrelated files/20 tests failed: default `127.0.0.1:5432` PostgreSQL
connection refusals plus unrelated SDLC/module/audit artifact and JSONL migration-inventory
assertions. No B0030-focused test or owner failed. Live OpenRouter smoke was not run because
credentials were not authorized; deterministic fake-provider persistence is the required owner.