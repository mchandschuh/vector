# B0028-02d — Forward the exact live task contract into Cline

## Root cause

The P9-76 owner called `runtime.run(exactProposalContract)`, but the returned runtime
object defined `run()` without parameters and always passed only `context.rendered` to
`ClineAdapter`. The exact owner-bound proposal/provenance contract therefore never
reached the model-facing prompt.

## Required work

- Let `runtime.run(transientPrompt)` accept the caller-supplied bounded task contract.
- Pass that exact string to `ClineAdapter.run()`.
- Preserve the default context-only behavior for callers that omit the argument.
- Add a focused source/behavior regression proving the supplied task contract is forwarded.

## Planned commit

`B0028-C2d: Forward exact P9-76 live task contract`

## Status

`proven` in `ad805cb`. The owner now forwards the supplied transient task contract and
the focused forwarding regression passed.
