# B0028-02 — Repair P9-76 owner fixture target admission

## Required work

- Change only the live owner’s seeded product logical type from `feature` to `product`.
- Add bounded diagnostic output for target registration/readiness/claim failure if needed;
  include only safe reason codes and counts.
- Preserve the existing generic readiness and claim authorities.

## Acceptance criteria

- The fixture matches the canonical repository-bound planning provider contract.
- Provider-free syntax/typecheck and the existing repository-bound provider tests pass.
- No credential, prompt, transcript, or authority expansion is introduced.

## Planned commit

`B0028-C2: Repair P9-76 live fixture target admission`

## Status

`proven` across C2/C2a: the owner now seeds the canonical `product` logical type and
schema-valid `kind: digital` payload, and bounded admission diagnostics are present.
