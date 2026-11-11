# B0021-02 — Investigate and repair `audit.command-introspection`

## Investigation finding

`command_introspection_test.js` launches `src/cli/main.ts` with `spawnSync(TSX,
[CLI, ...args])` and does not parse or forward the aggregate database arguments.
The first help command therefore starts against the resolver's unrelated defaults and
returns `INTERNAL_ERROR` before command introspection executes.

## Investigation commit

Committed as `0027ff3`: `B0021-02 investigate command-introspection database routing`.

## Repair commit

Committed as `b297b00`: append canonical explicit `--db-*` arguments to every nested CLI invocation
that exercises the real runtime, while leaving the TypeScript probe provider-free.

Validation: fresh fixture preparation passed; all command-introspection steps and
invariants passed; teardown/data absence passed. The fresh B0021 aggregate on 2026-09-27
passed all 155 selected audits with zero failures.
