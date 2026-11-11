# B0044 — Align P9-40–P9-42 with the selected facade contract
## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Update the P9-40/P9-41/P9-42 provider-free audit expectations to match the approved B0027
Cline facade contract after B0043 preserves canonical operation IDs in tool descriptions.

## Observed defect

Fresh B0043-C1 focused owners reach and complete their restricted sessions, but fail stale
owner assertions:

- owners expect `extraTools.length === 2`, while B0027 requires the generic
  `agent.facade.help@1` tool plus the two selected role tools (`3` total);
- P9-42 expects unselected authority-like operations to throw, while the approved facade
  contract returns structured expected-failure envelopes for selected/known operations that
  are unavailable through the host.

B0027 explicitly establishes selected-facade help, bounded failure envelopes, and unchanged
host-side authorization as the contract. This is audit expectation drift, not a reason to
remove help or weaken fail-closed behavior.

## Scope

- Update P9-40/P9-41/P9-42 descriptions and assertions to require three model-facing tools,
  including help, and the structured expected-failure response for unavailable operations.
- Preserve exact canonical host call assertions, session restrictions, authority negatives,
  teardown, and provider-free scope.

## Explicit non-goals

- Do not change `ClineAdapter`, facade semantics, tool selection, host authorization, or
  session security.
- Do not remove the help facade or convert expected failure envelopes into thrown errors.
- Do not claim live evidence or P9 promotion.

## Numbered delivery plan

| Commit | Purpose | Affected files | Required evidence | Intended subject |
| --- | --- | --- | --- | --- |
| C1 | Align P9-40/P9-41/P9-42 audit expectations with B0027/B0043 facade behavior. | Three P9 owner scripts; B0044/current-task dossier | syntax; focused fresh owners; teardown/absence; diff check | `B0044-C1: Align P9 facade audit expectations` |
| C2 | Reclassify aggregate after facade audit correction. | B0044/current-task evidence | fresh provider-free aggregate | `B0044-C2: Validate P9 facade audit expectations` |

## Status

The stale expectation was repaired in B0044-C1. Fresh focused run
`b0044-c1-focused-1790872128-4133698` passed P9-40/P9-41/P9-42 with all declared
invariants and teardown/absence.