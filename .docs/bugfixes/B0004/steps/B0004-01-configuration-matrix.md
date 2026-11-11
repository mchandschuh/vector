# B0004-01 — Build a safe configuration matrix reproducer

## Contract

Compare the successful interactive request with the failing P8-18 request while varying
one material dimension at a time:

- profile-selected model versus the successful interactive model;
- `enableTools` and built-in-tool posture;
- one admitted `extraTools` entry versus no extra tool;
- identical versus profile-composed system/prompt context.

Each case must use a disposable isolated session, bounded prompt/config summaries, and
the B0003 pre-model trace. The matrix must never claim P8 success; it only identifies
which difference correlates with the SDK failure.

## Evidence

- Fresh-process fake/SDK matrix with stable case IDs and safe result classifications.
- No raw secrets, transcripts, or unbounded provider output.

## Status

Implemented as part of B0004-C1 documentation/contract setup. The response and tool-call
trace requirements are now explicit; the runtime matrix remains dependent on the shared
event normalizer and is not yet proven.