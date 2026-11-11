# B0030-04 — Expose embedding commands in the compiled CLI

## Objective

Repair command discovery so the commands present in the source repository are available from
the compiled runtime used by operators.

## Observed defect

The source command discovery in:

```text
/home/michael/src/personal/vector/src/cli/main.ts
```

recursively accepts only filenames ending in `.command.ts`. The compiled runtime contains
`.command.js` files under `dist/commands`, so discovery returns no embedding commands in the
built CLI.

## Required work

- Make discovery build-aware and safe for source and compiled runtimes.
- Avoid loading source TypeScript files from a compiled production runtime.
- Preserve nested command-family registration.
- Preserve command-file capability metadata.
- Add a fresh-process discovery regression after build.

The compiled CLI must expose at least:

```text
vector embeddings status
vector embeddings requeue
vector embeddings process
vector embeddings reconcile
vector embeddings recompute
```

## Acceptance criteria

- `node ./bin/vector.js embeddings --help` exposes the family.
- Each supported subcommand has usable `--help` output.
- The command registry contains expected names in a fresh process.
- Existing command families and emergency startup behavior remain unchanged.
- Source-runner and compiled-runtime discovery both pass.

## Planned commit

`B0030-C4: Expose embedding repair commands in compiled CLI`

## Status

`proven` in C4 for the implemented command family. `src/cli/main.ts` now selects `.command.ts`
for source runtime and `.command.js` for compiled runtime, and direct imports no longer start
the CLI. CLI unit routing passed 15/15; typecheck/build passed; fresh-process audit
`audit:b0030-compiled-cli --strict` passed B1/B2. The audit proves status/requeue/process/reconcile
discovery; a fresh disposable PostgreSQL compiled-help owner passed the family plus each of
status/requeue/process/reconcile with exit 0 and teardown absence. `recompute` remains C5 and is
not claimed here.