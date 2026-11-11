# B0027-03 — Bind complete schemas to Cline and prove regressions

## Objective

Use the renderer in the Cline startup boundary and add executable coverage for the
model-facing contract without weakening host authority.

## Required work

- Replace the current profile/transient-only prompt assembly with the renderer output.
- Compose the prompt before SDK session creation.
- Keep `extraTools[].inputSchema` sourced from the same manifest schemas.
- Add focused Vitest coverage for exact schema presence, ordering, selected-only
  visibility, generic facade schemas, and prompt-size rejection.
- Add a provider-free strict audit with named invariants and explicit non-goals.

## Acceptance criteria

- The effective `start.prompt` and `config.systemPrompt` contain the same complete
  selected-facade schema contract.
- An unselected operation's ID and schema cannot leak through the prompt.
- Oversized prompts do not create a provider session.
- Existing host-side invalid-input and output validation tests continue to pass.

## Planned commit

`B0027-C3: Bind complete facade schemas to Cline prompts`

## Status

`proven`. C3 committed as `79235c0`; the final focused suite passed 31 tests and the
strict provider-free audit proved all three declared invariants.
