# B0007-07 — Define provider-free versus live-evidence aggregate policy

## Contract

Define `audit:log-all` behavior for audits that require explicit provider/network/cost
authorization. The default aggregate mode must not contact a provider, manufacture live
evidence, or claim Phase 08 promotion. It must report provider-required audits as intentionally
not run/blocked with stable reasons, or accept explicit operator-supplied live evidence inputs
under a documented live mode.

The policy must preserve the current fail-closed behavior of JavaScript/Python real-agent
audits and the P8 final gate’s requirement for independently recorded evidence identifiers.

## Affected artifacts

- B0007 runner design from `B0007-01`;
- aggregate audit documentation and mode handling;
- P8 live-provider audit invocation/evidence conventions;
- focused policy tests and B0007 evidence.

## Evidence

- offline mode runs with no provider request and clearly reports live audits unavailable;
- explicit live mode requires all documented opt-ins/settings and never logs secrets;
- final-gate N1/N2 cannot pass without independent evidence IDs;
- no provider-free run reports `PROMOTED PHASE_08`;
- log/exit status distinguishes failed audits from intentional provider-blocked audits.

## Dependencies

B0007-01 runner and Phase 08 evidence policy. This step does not authorize or perform a
provider-backed run by itself.

## Proposed commit

`B0007-07: Preserve fail-closed live-evidence audit policy`

## Status

Implemented and proven at the provider-free policy boundary by B0007-11 and B0007-13.
The default runner remains provider-free, reports the three live prerequisites as
blocked with stable reasons, preserves strict exit `1`, and never manufactures live
evidence or Phase 08 promotion. Any explicitly authorized live-mode execution remains
outside this provider-free closure.