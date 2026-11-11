# B0001-08 — Document and close the profile-driven runtime change

## Objective

Update durable architecture/planning documentation and complete the B0001 review gate
without overstating live evidence or obscuring remaining P8-18 limitations.

## Dependencies

All previous B0001 implementation and validation steps.

## Documentation scope

Update the relevant sections of:

- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/06/instructions-and-prompts.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/08/todo.md`
- `/home/michael/src/personal/vector/.docs/long-term-planning/cline_sdk_plan_act_automation_lessons.md`

Document these final decisions:

1. Autonomous Workflow profiles own an extensible `agentSettings` object.
2. `systemPrompt` is literal, versioned profile data with no variables/templates.
3. `modelChain` is an ordered role-owned array of `{ provider, model }` entries.
4. B0001 selects only the first entry; escalation/fallback is explicitly deferred.
5. `openrouter` and OpenRouter-style model IDs are the initial convention.
6. The runtime transports the complete `agentSettings` object.
7. The SDK adapter derives `providerId`, `modelId`, `systemPrompt`, and API-key input
   only at the Cline boundary.
8. Application configuration owns secret injection and live-provider enablement.
9. Profile descriptors, manifests, traces, durable context bundles, and failure receipts
   do not store or expose API keys, raw prompts, transcripts, or sensitive context.
10. Future `agentSettings` additions may include token limits, logging/debug controls,
    retry policy, or other runtime policy without creating a second configuration
    boundary; each addition will require contract validation, digest coverage, and tests.
11. Profile changes are immutable/versioned and require explicit checked-in declaration
    and durable configuration updates; old `modelConstraints` configuration is not
    supported.

Document the Cline SDK startup finding and correction, including that the installed
`CoreSessionConfig` requires `providerId`, `modelId`, and `systemPrompt`, while the exact
minified `.trim()` call was not independently identified.

## Current-task dossier

Refresh, without deleting the existing P8-18 history:

- `/home/michael/src/personal/vector/.docs/current-task/todo.md`
- `/home/michael/src/personal/vector/.docs/current-task/notes.md`
- `/home/michael/src/personal/vector/.docs/current-task/review.md`

Add a clearly labeled B0001 section that records:

- the objective and approved schema decisions;
- no-backward-compatibility scope;
- the eight step documents and intended commit boundaries;
- dependencies on the existing in-progress P8-18 working tree;
- every blocking/required evidence tier;
- the prior `undefined.trim` live finding;
- live-provider/container/teardown limitations if they remain;
- the fact that unrelated existing P8-18 changes must not be reverted or folded into the
  B0001 implementation.

The dossier must distinguish B0001 plan/documentation work from implementation evidence.

## Final review

Before marking B0001 complete:

1. Re-read the user request and all eight step documents.
2. Confirm every existing profile configuration was migrated.
3. Search for stale `modelConstraints` profile usage and placeholder values.
4. Search for accidental provider/model/global Cline lookup in the P8-18 path.
5. Inspect the final diff and verify no direct prototype modification occurred.
6. Verify no module-owned SQL/DDL was added.
7. Verify every blocking/required criterion has fresh evidence at the required tier, or
   is explicitly `implemented-unproven`, `blocked`, or `deferred` with an owner.
8. Run `git diff --check` after the final documentation change.

Suggested searches:

```bash
grep -R -E "modelConstraints|policy-selected|provider: 'configured'" src modules scripts tests --exclude-dir=node_modules
grep -R -E "readDefaultProviderSettings|\.cline/data/settings" src scripts --exclude-dir=node_modules
git diff --stat
git diff --check
```

## Completion evidence

Documentation review is a separate evidence tier. It cannot replace the required unit,
integration, adapter, or fresh-process live evidence from B0001-07.

## Non-goals

- Do not add token-limit/logging behavior in B0001.
- Do not implement model escalation.
- Do not rewrite historical P8-18 evidence to claim success.
- Do not commit unrelated working-tree changes.

## Intended commit

`B0001: Document profile-driven agent runtime`
